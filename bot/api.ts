// ── Telegram Bot API client (thin, Result-shaped, never throws) ─────────────
// Назначение: единственная точка выхода в Bot API для текстового MVP-бота
// (пункт 34). Предусловия: валидный токен бота от BotFather. Постусловия:
// любой сбой сети/API возвращается как { ok: false, error } — наверх не летит
// ничего. Инварианты: бот детерминирован — здесь нет ни состояния, ни ИИ.
// Каналы выставления профиля (setMyName и пр.) здесь не нужны — см.
// tools/telegram/set_bot_profile.ps1 (ревью v0.2 §3.2: их нет и в Composio).

export interface TgChat {
  id: number
  /** private | group | supergroup | channel — чат обсуждения не является игровым. */
  type?: string
}

export interface TgUser {
  id?: number
  first_name?: string
  language_code?: string
}

export interface TgMessage {
  message_id: number
  chat: TgChat
  from?: TgUser
  text?: string
  /** Тема приватного чата (Bot API 9.3); в обычном чате поле отсутствует. */
  message_thread_id?: number
  is_topic_message?: boolean
}

/** Нажатие inline-кнопки. message есть всегда: бот правит именно это сообщение. */
export interface TgCallbackQuery {
  id: string
  from?: TgUser
  data?: string
  message?: { message_id: number; chat: TgChat; message_thread_id?: number }
}

/** Bot API 10.4: запрос из HTML-виджета (тап или фоновый refresh). */
export interface TgWidgetQuery {
  id: string
  from?: TgUser
  chat?: TgChat
  message_id?: number
  inline_message_id?: string
  chat_instance?: string
  data: string
  widget_id?: string
}

/**
 * Бот добавлен/удалён в группе. Отдельный апдейт нужен, чтобы поздороваться
 * в чате обсуждения, не дожидаясь первой команды.
 */
export interface TgChatMemberUpdate {
  chat: TgChat
  from?: TgUser
  new_status?: string
}

export interface TgUpdate {
  update_id: number
  message?: TgMessage
  callback_query?: TgCallbackQuery
  widget_query?: TgWidgetQuery
  my_chat_member?: TgChatMemberUpdate
}

export interface ApiResult<T> {
  ok: boolean
  data?: T
  error?: string
}

const API_BASE = 'https://api.telegram.org'
const REQUEST_TIMEOUT_MS = 65_000 // getUpdates long poll (50s) + запас
const SEND_ATTEMPTS = 3 // сброс IPv6-соединения к api.telegram.org бывает разовым
const RETRY_DELAY_MS = [250, 600] // короткая пауза перед повтором отправки

/** Транспортный сбой (connection reset / network), а не ошибка Bot API. */
function isTransportError(error: string): boolean {
  return /connection reset|connection error|fetch failed|network|econnreset|econnrefused|timeout|aborted/i.test(error)
}

/** Повторяем только сетевые сбои; ошибки Bot API (`ok:false`) не ретраим. */
async function withRetry<T>(method: string, send: () => Promise<ApiResult<T>>): Promise<ApiResult<T>> {
  // getUpdates — long poll: повтор при таймауте удваивает ожидание, не ретраим.
  const attempts = method === 'getUpdates' ? 1 : SEND_ATTEMPTS
  for (let attempt = 0; attempt < attempts; attempt++) {
    const result = await send()
    if (result.ok || !result.error || !isTransportError(result.error)) return result
    if (attempt + 1 < attempts) await new Promise((r) => setTimeout(r, RETRY_DELAY_MS[attempt] ?? 600))
  }
  return { ok: false, error: 'transport error after retries' }
}

/** Один вызов Bot API. Предусловие: token непустой. */
function call<T>(token: string, method: string, payload?: unknown): Promise<ApiResult<T>> {
  return withRetry(method, async () => {
    try {
      const res = await fetch(`${API_BASE}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload ?? {}),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
      const json = (await res.json()) as { ok: boolean; result?: T; description?: string }
      if (!json.ok) return { ok: false, error: json.description ?? 'unknown error' }
      return { ok: true, data: json.result }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })
}

/** Вызов Bot API с multipart (файлы): content-type выставит fetch по boundary. */
function callForm<T>(token: string, method: string, form: FormData): Promise<ApiResult<T>> {
  return withRetry(method, async () => {
    try {
      const res = await fetch(`${API_BASE}/bot${token}/${method}`, {
        method: 'POST',
        body: form,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
      const json = (await res.json()) as { ok: boolean; result?: T; description?: string }
      if (!json.ok) return { ok: false, error: json.description ?? 'unknown error' }
      return { ok: true, data: json.result }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  })
}

/** sendPhoto с сгенерированным PNG (без публичной ссылки на файл). */
export function sendPhotoBytes(
  token: string,
  chatId: number | string,
  bytes: Uint8Array,
  caption?: string,
  replyMarkup?: unknown,
  threadId?: number | null,
): Promise<ApiResult<{ message_id: number }>> {
  const form = new FormData()
  form.set('chat_id', String(chatId))
  if (threadId != null) form.set('message_thread_id', String(threadId))
  form.set('photo', new Blob([bytes as BlobPart], { type: 'image/png' }), 'card.png')
  if (caption) form.set('caption', caption)
  if (replyMarkup) form.set('reply_markup', JSON.stringify(replyMarkup))
  return callForm(token, 'sendPhoto', form)
}

/** sendDocument: файл (например, JSON-разбор партии) без публичной ссылки. */
export function sendDocument(
  token: string,
  chatId: number | string,
  bytes: Uint8Array,
  fileName: string,
  caption?: string,
  replyMarkup?: unknown,
  threadId?: number | null,
  mimeType = 'application/json',
): Promise<ApiResult<{ message_id: number }>> {
  const form = new FormData()
  form.set('chat_id', String(chatId))
  if (threadId != null) form.set('message_thread_id', String(threadId))
  form.set('document', new Blob([bytes as BlobPart], { type: mimeType }), fileName)
  if (caption) form.set('caption', caption)
  if (replyMarkup) form.set('reply_markup', JSON.stringify(replyMarkup))
  return callForm(token, 'sendDocument', form)
}

/** editMessageMedia: заменить фото карточки, не создавая новое сообщение. */
export function editPhotoBytes(
  token: string,
  chatId: number,
  messageId: number,
  bytes: Uint8Array,
  caption?: string,
  replyMarkup?: unknown,
): Promise<ApiResult<unknown>> {
  const form = new FormData()
  form.set('chat_id', String(chatId))
  form.set('message_id', String(messageId))
  const media: Record<string, unknown> = { type: 'photo', media: 'attach://card' }
  if (caption) media.caption = caption
  if (replyMarkup) media.reply_markup = replyMarkup
  form.set('media', JSON.stringify(media))
  form.set('card', new Blob([bytes as BlobPart], { type: 'image/png' }), 'card.png')
  return callForm(token, 'editMessageMedia', form)
}

/** getUpdates long polling: offset + 50s, текст и нажатия кнопок. */
export function getUpdates(token: string, offset: number, timeoutSec = 50): Promise<ApiResult<TgUpdate[]>> {
  return call<TgUpdate[]>(token, 'getUpdates', {
    offset,
    timeout: timeoutSec,
    allowed_updates: ['message', 'callback_query', 'widget_query', 'my_chat_member'],
  })
}

/** getMe — самопроверка токена при старте. BotFullInfo с 10.5 несёт флаги тем. */
export function getMe(token: string): Promise<ApiResult<{ id?: number; username?: string; has_topics_enabled?: boolean; has_topic_sidebar?: boolean }>> {
  return call(token, 'getMe')
}

/** getChatMember: проверка прав бота в канале перед публикацией. */
export function getChatMember(
  token: string,
  chatId: number | string,
  userId: number,
): Promise<ApiResult<{ status: string; can_post_messages?: boolean; can_delete_messages?: boolean }>> {
  return call(token, 'getChatMember', { chat_id: chatId, user_id: userId })
}

/**
 * setMySettings (10.5): глобальные настройки тем. Вызывается одноразово
 * служебным скриптом, не при каждом апдейте.
 */
export function setMySettings(token: string, settings: Record<string, unknown>): Promise<ApiResult<true>> {
  return call(token, 'setMySettings', settings)
}

/** createForumTopic (9.4): темы в приватном чате с ботом. */
export function createForumTopic(
  token: string,
  chatId: number,
  name: string,
  iconColor: number,
): Promise<ApiResult<{ message_thread_id: number; name: string; icon_color: number }>> {
  return call(token, 'createForumTopic', { chat_id: chatId, name, icon_color: iconColor })
}

/** editForumTopic (9.4): переименовать темы при смене языка интерфейса. */
export function editForumTopic(
  token: string,
  chatId: number,
  threadId: number,
  name: string,
  iconColor?: number,
): Promise<ApiResult<true>> {
  return call(token, 'editForumTopic', {
    chat_id: chatId,
    message_thread_id: threadId,
    name,
    ...(iconColor != null ? { icon_color: iconColor } : {}),
  })
}

/** Частично созданные темы удаляем, чтобы повтор не плодил пустые ветки. */
export function deleteForumTopic(token: string, chatId: number, threadId: number): Promise<ApiResult<true>> {
  return call(token, 'deleteForumTopic', { chat_id: chatId, message_thread_id: threadId })
}

/** sendMessage: plain text (без parse_mode — не экранируем пользовательский ввод). */
export function sendMessage(
  token: string,
  chatId: number | string,
  text: string,
  replyMarkup?: unknown,
  threadId?: number | null,
): Promise<ApiResult<{ message_id: number }>> {
  const payload: Record<string, unknown> = { chat_id: chatId, text, disable_web_page_preview: true }
  if (replyMarkup) payload.reply_markup = replyMarkup
  if (threadId != null) payload.message_thread_id = threadId
  return call(token, 'sendMessage', payload)
}

/** Параметры sendWidget (Bot API 10.4). HTML фиксирован, данные меняются отдельно. */
export interface SendWidgetParams {
  chat_id: number | string
  message_thread_id?: number
  html: string
  width?: number
  height?: number
  public_data?: string
  chat_data?: string
  caption?: string
  show_caption_above_media?: boolean
  allow_queries?: boolean
  reply_markup?: unknown
  disable_notification?: boolean
}

/** sendWidget (10.4): сообщение с HTML-виджетом. Только приватные чаты в проде. */
export function sendWidget(
  token: string,
  params: SendWidgetParams,
): Promise<ApiResult<{ message_id: number }>> {
  return call(token, 'sendWidget', params)
}

/** editMessageWidgetData (10.4): бот — единственный писатель состояния виджета. */
export function editMessageWidgetData(
  token: string,
  chatId: number | string,
  messageId: number,
  chatData: string,
): Promise<ApiResult<true>> {
  return call(token, 'editMessageWidgetData', {
    chat_id: chatId,
    message_id: messageId,
    chat_data: chatData,
  })
}

/** answerWidgetQuery (10.4): обязательный ответ в течение 15 с. */
export function answerWidgetQuery(
  token: string,
  widgetQueryId: string,
  data?: string,
): Promise<ApiResult<true>> {
  return call(token, 'answerWidgetQuery', {
    widget_query_id: widgetQueryId,
    ...(data != null ? { data } : {}),
  })
}

/**
 * sendRichMessage (Bot API 10.1): нативное сообщение с блоками. Клиентский
 * текст не разбираем — rich_message собирается чистым построителем в rich.ts.
 */
export function sendRichMessage(
  token: string,
  chatId: number,
  richMessage: unknown,
  replyMarkup?: unknown,
  threadId?: number | null,
): Promise<ApiResult<{ message_id: number }>> {
  const payload: Record<string, unknown> = { chat_id: chatId, rich_message: richMessage }
  if (replyMarkup) payload.reply_markup = replyMarkup
  if (threadId != null) payload.message_thread_id = threadId
  return call(token, 'sendRichMessage', payload)
}

/** editMessageText: живая панель груза (замена sendChecklist — недоступен боту). */
export function editMessageText(
  token: string,
  chatId: number,
  messageId: number,
  text: string,
  replyMarkup?: unknown,
): Promise<ApiResult<unknown>> {
  const payload: Record<string, unknown> = { chat_id: chatId, message_id: messageId, text }
  if (replyMarkup) payload.reply_markup = replyMarkup
  return call(token, 'editMessageText', payload)
}

/**
 * editMessageText с rich_message: Bot API правит и обычный, и rich-текст.
 * Так «карточка хода» остаётся одним сообщением на партию даже без виджета.
 */
export function editRichMessage(
  token: string,
  chatId: number,
  messageId: number,
  richMessage: unknown,
  replyMarkup?: unknown,
): Promise<ApiResult<unknown>> {
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    message_id: messageId,
    rich_message: richMessage,
  }
  if (replyMarkup) payload.reply_markup = replyMarkup
  return call(token, 'editMessageText', payload)
}

/** editMessageCaption: держим текстовый фолбэк виджета в том же сообщении. */
export function editMessageCaption(
  token: string,
  chatId: number,
  messageId: number,
  caption: string,
): Promise<ApiResult<unknown>> {
  return call(token, 'editMessageCaption', {
    chat_id: chatId,
    message_id: messageId,
    caption,
  })
}

/** Заменить inline-клавиатуру на месте (без нового сообщения в чате). */
export function editMessageReplyMarkup(
  token: string,
  chatId: number | string,
  messageId: number,
  replyMarkup: unknown,
): Promise<ApiResult<{ message_id: number }>> {
  return call(token, 'editMessageReplyMarkup', {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: replyMarkup,
  })
}

/** Снять inline-клавиатуру с отработавшего сообщения (иначе кнопки живут вечно). */
export function clearInlineKeyboard(token: string, chatId: number, messageId: number): Promise<ApiResult<unknown>> {
  return call(token, 'editMessageReplyMarkup', {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: { inline_keyboard: [] },
  })
}

/** Удалить старую rich-карточку: на смену ей приходят три PNG-сообщения. */
export function deleteMessage(token: string, chatId: number, messageId: number): Promise<ApiResult<true>> {
  return call(token, 'deleteMessage', { chat_id: chatId, message_id: messageId })
}

/**
 * answerCallbackQuery — обязательный ответ на нажатие, иначе у клиента крутится
 * спиннер. Предусловия: id получен из апдейта. Постусловия: никогда не бросает.
 */
export function answerCallbackQuery(token: string, callbackId: string, text?: string): Promise<ApiResult<true>> {
  const payload: Record<string, unknown> = { callback_query_id: callbackId }
  if (text) payload.text = text
  return call(token, 'answerCallbackQuery', payload)
}
