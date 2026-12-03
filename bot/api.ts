// ── Telegram Bot API client (thin, Result-shaped, never throws) ─────────────
// Назначение: единственная точка выхода в Bot API для текстового MVP-бота
// (пункт 34). Предусловия: валидный токен бота от BotFather. Постусловия:
// любой сбой сети/API возвращается как { ok: false, error } — наверх не летит
// ничего. Инварианты: бот детерминирован — здесь нет ни состояния, ни ИИ.
// Каналы выставления профиля (setMyName и пр.) здесь не нужны — см.
// tools/telegram/set_bot_profile.ps1 (ревью v0.2 §3.2: их нет и в Composio).

export interface TgChat {
  id: number
}

export interface TgUser {
  first_name?: string
  language_code?: string
}

export interface TgMessage {
  message_id: number
  chat: TgChat
  from?: TgUser
  text?: string
}

export interface TgUpdate {
  update_id: number
  message?: TgMessage
}

export interface ApiResult<T> {
  ok: boolean
  data?: T
  error?: string
}

const API_BASE = 'https://api.telegram.org'
const REQUEST_TIMEOUT_MS = 65_000 // getUpdates long poll (50s) + запас

/** Одна цельная вызов Bot API. Предусловие: token непустой. */
async function call<T>(token: string, method: string, payload?: unknown): Promise<ApiResult<T>> {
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
}

/** getUpdates long polling: offset + 50s, только текстовые сообщения. */
export function getUpdates(token: string, offset: number, timeoutSec = 50): Promise<ApiResult<TgUpdate[]>> {
  return call<TgUpdate[]>(token, 'getUpdates', {
    offset,
    timeout: timeoutSec,
    allowed_updates: ['message'],
  })
}

/** getMe — самопроверка токена при старте. */
export function getMe(token: string): Promise<ApiResult<{ username?: string }>> {
  return call(token, 'getMe')
}

/** sendMessage: plain text (без parse_mode — не экранируем пользовательский ввод). */
export function sendMessage(
  token: string,
  chatId: number,
  text: string,
  replyMarkup?: unknown,
): Promise<ApiResult<{ message_id: number }>> {
  const payload: Record<string, unknown> = { chat_id: chatId, text, disable_web_page_preview: true }
  if (replyMarkup) payload.reply_markup = replyMarkup
  return call(token, 'sendMessage', payload)
}

/** editMessageText: живая панель груза (замена sendChecklist — недоступен боту). */
export function editMessageText(
  token: string,
  chatId: number,
  messageId: number,
  text: string,
): Promise<ApiResult<unknown>> {
  return call(token, 'editMessageText', { chat_id: chatId, message_id: messageId, text })
}
