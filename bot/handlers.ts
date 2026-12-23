// ── Маршрутизация сообщений и нажатий бота ───────────────────────────────────
// Назначение: один routeUpdate на апдейт — команды, текстовые алиасы кнопок,
// inline-кнопки (callback_query) и игровой текст по фазе сессии.
// Состояние — Map по chatId; перед апдейтом сессия поднимается из store, после —
// сохраняется (общий путь для long polling и вебхука).
// Инварианты: ни один обработчик не бросает; ошибки — сообщение в чат.
// Фаза A интерфейса: главные действия — inline-кнопки, текст остаётся запасным.

import {
  answerCallbackQuery,
  answerWidgetQuery,
  clearInlineKeyboard,
  createForumTopic,
  deleteForumTopic,
  deleteMessage,
  editForumTopic,
  editMessageCaption,
  editMessageReplyMarkup,
  editMessageText,
  editMessageWidgetData,
  editPhotoBytes,
  sendDocument,
  sendMessage,
  sendPhotoBytes,
  sendRichMessage,
  type TgCallbackQuery,
  type TgChat,
  type TgChatMemberUpdate,
  type TgMessage,
  type TgUpdate,
  type TgWidgetQuery,
} from './api.ts'
import { renderCardImages } from './art.ts'
import { formatStartPayload, parseStartPayload, payloadAnswer } from './channel.ts'
import { formatPoint, parseNotation } from '../src/engine/rules.ts'
import type { BotSessionStore } from './sessionStore.ts'
import {
  acceptPlayerOrder,
  botPasses,
  botRequestsForYou,
  checkPlayerOrder,
  createSession,
  enginePlaces,
  finishIfCargoExhausted,
  markAwaiting,
  playerPasses,
  playerPlaces,
  respondToBotFairPlay,
  type BotMoveOutcome,
  type BotSession,
  type PlayerMoveOutcome,
} from './game.ts'
import { languageName, localizeReason, pickLang, t, type Lang } from './i18n.ts'
import {
  channelSourceKeyboard,
  chatKeyboard,
  fairPlayKeyboard,
  finalKeyboard,
  gameTopicKeyboard,
  langKeyboard,
  menuKeyboard,
  parseCallback,
  parsePvpInvite,
  placeKeyboard,
  pvpInviteKeyboard,
  pvpKeyboard,
  reviewKeyboard,
  reviewTopicKeyboard,
} from './keyboards.ts'
import { buildReviewBundle, reviewDate, reviewDocumentText, reviewFileName } from './review.ts'
import { MemoryLangStore, type BotLangStore } from './langStore.ts'
import { anchorPlacement, parsePlacement, suggestNotationFix } from './parse.ts'
import { finalCard } from './rich.ts'
import {
  decodeWidgetRequest,
  encodeWidgetState,
  stateFromSession,
  widgetCaption,
} from './widget.ts'
import {
  MemoryTopicStore,
  TOPIC_ICONS,
  TOPIC_KEYS,
  topicNames,
  type BotTopicStore,
  type BotTopics,
  type TopicKey,
} from './topics.ts'
import type { Difficulty } from '../src/engine/opponentEngine.ts'
import type { FigureDef } from '../src/engine/rules.ts'

export interface RouteDeps {
  figures: FigureDef[]
  store: BotSessionStore
  /** Темы живут дольше партии; без store бот работает в обычном чате. */
  topics?: BotTopicStore
  /** Виджеты 10.4 пока только в приватном чате; по умолчанию выключены. */
  widgets?: boolean
  /** Явный выбор /lang; без него язык берётся из Telegram language_code. */
  langs?: BotLangStore
}

const sessions = new Map<number, BotSession>()
const defaultLangStore = new MemoryLangStore()
/** Язык текущего апдейта: явный выбор перекрывает сессию и language_code. */
const updateLangs = new Map<number, Lang>()
/** Виджеты включаются только там, где Bot API 10.4 их поддерживает. */
let widgetsEnabled = false
/** Полный набор figure нужен панели доступных грузов; сессия хранит только остаток. */
let allFigures: FigureDef[] = []
/** Активная тема чата в текущем апдейте. null = обычный чат без тем. */
const threads = new Map<number, number | null>()
/** Три темы пользователя, уже загруженные из хранилища. */
const chatTopics = new Map<number, BotTopics>()

function currentThread(chatId: number): number | null {
  return threads.get(chatId) ?? null
}

/** Язык ответа: явный /lang > язык партии > language_code Telegram. */
function effectiveLang(chatId: number, fallback: Lang): Lang {
  return updateLangs.get(chatId) ?? fallback
}

function setThread(chatId: number, threadId: number | null): void {
  if (threadId == null) threads.delete(chatId)
  else threads.set(chatId, threadId)
}

/**
 * Создать три темы один раз на пользователя. Если forum topic mode выключен,
 * Bot API ответит ошибкой — бот молча продолжает работать в обычном чате.
 */
async function ensureTopics(
  token: string,
  chatId: number,
  lang: Lang,
  store: BotTopicStore,
): Promise<BotTopics | null> {
  const existing = await store.load(chatId)
  if (existing) {
    chatTopics.set(chatId, existing)
    return existing
  }

  const names = topicNames(lang)
  const created: Partial<Record<TopicKey, number>> = {}
  for (const key of TOPIC_KEYS) {
    const result = await createForumTopic(token, chatId, names[key], TOPIC_ICONS[key])
    if (!result.ok || !result.data) {
      for (const done of TOPIC_KEYS) {
        const id = created[done]
        if (id != null) await deleteForumTopic(token, chatId, id)
      }
      return null
    }
    created[key] = result.data.message_thread_id
  }
  const topics = created as BotTopics
  await store.save(chatId, topics)
  chatTopics.set(chatId, topics)

  const intros: Record<TopicKey, string> = {
    game: 'topicGameIntro',
    daily: 'topicDailyIntro',
    review: 'topicReviewIntro',
  }
  for (const key of TOPIC_KEYS) {
    await sendMessage(token, chatId, t(lang, intros[key]), undefined, topics[key])
  }
  return topics
}

/** Отправка переведённого сообщения; markup — inline-клавиатура, если нужна. */
function send(
  token: string,
  chatId: number,
  lang: Lang,
  key: string,
  params: Record<string, string | number> = {},
  markup?: unknown,
): Promise<void> {
  return sendWithId(token, chatId, lang, key, params, markup).then(() => undefined)
}

/** То же, но возвращает message_id — нужно для уборки транзиентных сообщений. */
async function sendWithId(
  token: string,
  chatId: number,
  lang: Lang,
  key: string,
  params: Record<string, string | number> = {},
  markup?: unknown,
): Promise<number | null> {
  const sent = await sendMessage(token, chatId, t(lang, key, params), markup, currentThread(chatId))
  return sent.ok && sent.data ? sent.data.message_id : null
}

/** Сообщение-«статус» этого апдейта: запоминаем id, чтобы удалить на следующем. */
async function sendTransient(
  token: string,
  session: BotSession,
  key: string,
  params: Record<string, string | number> = {},
  markup?: unknown,
): Promise<void> {
  const id = await sendWithId(token, session.chatId, session.lang, key, params, markup)
  if (id != null) (session.ephemeral ??= []).push(id)
}

/** Убрать диалоговый мусор прошлого апдейта: в фокусе остаются только картинки. */
async function flushEphemeral(token: string, session: BotSession): Promise<void> {
  const ids = session.ephemeral ?? []
  if (ids.length === 0) return
  session.ephemeral = []
  for (const id of ids) await deleteMessage(token, session.chatId, id)
}

/** Сетка заказа живёт до выбора фигуры; после выбора её удаляем. */
async function consumeOrderMessage(token: string, session: BotSession): Promise<void> {
  if (session.orderMessageId == null) return
  await deleteMessage(token, session.chatId, session.orderMessageId)
  session.orderMessageId = null
}

/** Игра идёт только в теме «Партия»; оттуда даём кнопку-переход. */
async function redirectToGameTopic(token: string, chatId: number, lang: Lang): Promise<void> {
  const topics = chatTopics.get(chatId)
  if (!topics) return
  await send(token, chatId, lang, 'topicGameOnly', {}, gameTopicKeyboard(lang, topics.game))
}

/** Список груза по /cargo: только номера, без схематичных панелей из кубиков. */
async function publishCargoPanel(token: string, session: BotSession): Promise<void> {
  const list = [...session.you.available.values()]
    .sort((a, b) => a.id - b.id)
    .map((f) => f.label)
    .join(' ')
  const text = t(session.lang, 'cargoPanel', { left: session.you.available.size, list })
  const existing = session.cargoPanelMessageId
  if (existing) {
    const edited = await editMessageText(token, session.chatId, existing, text)
    if (edited.ok) return
  }
  const sent = await sendMessage(token, session.chatId, text, undefined, currentThread(session.chatId))
  if (sent.ok && sent.data) session.cargoPanelMessageId = sent.data.message_id
}

/** Текст под виджетом: при fair play явно повторяем вопрос. */
function widgetCaptionForSession(session: BotSession): string {
  const base = widgetCaption(session)
  if (session.phase !== 'you_fairplay') return base
  const pct = Math.round((session.pendingBotFairPlay?.ratio ?? 0) * 100)
  return t(session.lang, 'botFairPlayAsk', {
    fig: session.pendingForBot?.label ?? '',
    pct,
  }) + `\n\n${base}`
}

/** Старые rich/text карточки удаляем: вопрос теперь живёт ровно в одном PNG-caption. */
async function cleanupLegacyCard(token: string, session: BotSession): Promise<void> {
  if (session.moveCardMessageId != null) {
    const removed = await deleteMessage(token, session.chatId, session.moveCardMessageId)
    if (removed.ok) session.moveCardMessageId = null
  }
  if (session.widgetMessageId != null) {
    const removed = await deleteMessage(token, session.chatId, session.widgetMessageId)
    if (removed.ok) session.widgetMessageId = null
  }
  session.moveCardPlain = false
}

/**
 * Полная уборка визуала старой партии перед рестартом: три PNG, виджет,
 * rich-карточка, сетка заказа, панель груза и транзиентные сообщения.
 * Новый /play не должен оставлять на экране картинки прошлой игры.
 */
async function clearGameUi(token: string, session: BotSession): Promise<void> {
  const ids = [
    session.containerPhotoId,
    session.cargoPhotoId,
    session.figuresPhotoId,
    session.widgetMessageId,
    session.moveCardMessageId,
    session.orderMessageId,
    session.cargoPanelMessageId,
    ...(session.ephemeral ?? []),
  ].filter((id): id is number => typeof id === 'number')
  for (const id of ids) await deleteMessage(token, session.chatId, id)
  session.ephemeral = []
  session.containerPhotoId = null
  session.cargoPhotoId = null
  session.figuresPhotoId = null
  session.widgetMessageId = null
  session.moveCardMessageId = null
  session.orderMessageId = null
  session.cargoPanelMessageId = null
  session.lastMoveNote = null
}

/** Подписи к трём картинкам: вопрос задаётся ровно один раз — под грузом. */
function imageCaptions(session: BotSession) {
  const lang = session.lang
  // Ход бота живёт прямо под контейнерами: отдельное сообщение внизу чата
  // игрок не замечает, а картинка меняется на месте — без скролла.
  const head = [
    session.lastMoveNote ?? t(lang, 'widgetScore', { you: session.you.score, opp: session.opp.score }),
    t(lang, 'widgetHint'),
  ].join('\n')
  // Панель figure показывает груз того, кто делает следующий выбор.
  const panelPool = session.phase === 'you_order' ? session.opp.available : session.you.available
  const cargoLeft = session.phase === 'you_order'
    ? t(lang, 'botCargoLeft', { left: panelPool.size })
    : t(lang, 'moveCardCargoLeft', { left: panelPool.size })
  let question = ''
  let markup: unknown

  if (session.phase === 'you_place' && session.pendingForYou) {
    question = t(lang, 'yourCargo', {
      fig: session.pendingForYou.label,
      size: session.pendingForYou.size,
      hint: t(lang, 'placementHint'),
    })
    markup = placeKeyboard(lang)
  } else if (session.phase === 'you_fairplay') {
    const pct = Math.round((session.pendingBotFairPlay?.ratio ?? 0) * 100)
    question = t(lang, 'botFairPlayAsk', { fig: session.pendingForBot?.label ?? '', pct })
    markup = fairPlayKeyboard(lang)
  } else if (session.phase === 'you_order') {
    // Заказ без кнопок: номер вводится сообщением, а на экране уже стоят
    // контейнеры и панель figure — иначе непонятно, из чего выбирать.
    question = t(lang, 'youOrder')
  }
  return { head, cargoLeft, question, markup }
}

/**
 * Карточка хода — три PNG в стиле web view: контейнеры, выбранная фигура и
 * панель доступных figure. Сообщения редактируются, а не досылаются; старые
 * rich/text карточки с прошлых версий удаляются.
 */
async function publishImageCard(token: string, session: BotSession, error: string | null = null): Promise<void> {
  await cleanupLegacyCard(token, session)
  const images = renderCardImages(session, allFigures)
  const captions = imageCaptions(session)
  const thread = currentThread(session.chatId)
  const parts: {
    idKey: 'containerPhotoId' | 'cargoPhotoId' | 'figuresPhotoId'
    bytes: Uint8Array
    caption: string
    markup?: unknown
  }[] = [
    { idKey: 'containerPhotoId', bytes: images.container, caption: captions.head },
    {
      idKey: 'cargoPhotoId',
      bytes: images.cargo,
      caption: error ? `${captions.question}\n\n${error}` : captions.question,
      markup: captions.markup,
    },
    { idKey: 'figuresPhotoId', bytes: images.figures, caption: captions.cargoLeft },
  ]

  for (const part of parts) {
    const existing = session[part.idKey] ?? null
    if (existing != null) {
      // На cargo-сообщении кнопки могли остаться с прошлой фазы — снимаем их.
      const editMarkup = part.idKey === 'cargoPhotoId' ? (part.markup ?? { inline_keyboard: [] }) : undefined
      const edited = await editPhotoBytes(token, session.chatId, existing, part.bytes, part.caption, editMarkup)
      if (edited.ok) continue
    }
    const sent = await sendPhotoBytes(token, session.chatId, part.bytes, part.caption, part.markup, thread)
    if (sent.ok && sent.data) session[part.idKey] = sent.data.message_id
    else console.error('image card failed', part.idKey, sent.error ?? 'no message_id')
  }
}

/**
 * Новые ходы рисуются картинками. Старый widget-путь остаётся только для
 * доживающих widget_query: если бот уже успел отправить виджет, его состояние
 * обновляется, пока сообщение не заменится PNG-карточкой.
 */
async function syncMoveCard(
  token: string,
  session: BotSession,
  error: string | null = null,
  source: 'text' | 'widget' | 'inline' | 'system' = 'system',
): Promise<void> {
  if (session.phase === 'over') return
  if (source === 'widget' && widgetsEnabled && session.widgetMessageId != null) {
    const chatData = encodeWidgetState(stateFromSession(session, error))
    const data = await editMessageWidgetData(token, session.chatId, session.widgetMessageId, chatData)
    if (!data.ok) {
      console.error('editMessageWidgetData failed', data.error ?? 'unknown error')
      return
    }
    await editMessageCaption(token, session.chatId, session.widgetMessageId, widgetCaptionForSession(session))
    return
  }
  await publishImageCard(token, session, error)
}

/** Неактивный запас B4: старые сообщения с рядом/поворотом ещё могут доживать. */
function fallbackState(session: BotSession) {
  return { rows: session.rows, row: session.fallbackRow, q: session.fallbackQ }
}

/** Строка счёта + текущая фаза. */
function scoreLine(lang: Lang, session: BotSession): string {
  return t(lang, 'statusLine', {
    ys: session.you.score,
    os: session.opp.score,
    phase: t(lang, phaseKey(session), { fig: session.pendingForYou?.label ?? '' }),
  })
}

/**
 * Запрос хода: только строгая нотация. Три PNG-сообщения показывают оба
 * контейнера, выбранный груз и доступные figure; вопрос задаётся один раз —
 * в caption под выбранным грузом. Inline-сетка B4 неактивна: она подменяла
 * вторую точку поворотом 0°.
 */
async function askPlacement(token: string, session: BotSession): Promise<void> {
  if (!session.pendingForYou) return
  await publishImageCard(token, session)
  markAwaiting(session)
}

/**
 * Сменить язык без перезапуска партии: preference сохраняется, активная сессия
 * продолжается с того же места, а текущий вопрос повторяется на новом языке.
 */
async function setLanguage(
  token: string,
  chatId: number,
  messageId: number | null,
  lang: Lang,
  langStore: BotLangStore,
): Promise<void> {
  await langStore.save(chatId, lang)
  updateLangs.set(chatId, lang)
  const confirmation = t(lang, 'langChanged', { lang: languageName(lang) })
  if (messageId != null) await editMessageText(token, chatId, messageId, confirmation, langKeyboard(lang))
  else await send(token, chatId, lang, 'langChanged', { lang: languageName(lang) }, langKeyboard(lang))

  const topics = chatTopics.get(chatId)
  if (topics) {
    const names = topicNames(lang)
    for (const key of TOPIC_KEYS) await editForumTopic(token, chatId, topics[key], names[key])
  }

  const session = sessions.get(chatId)
  if (!session || session.phase === 'over') return
  session.lang = lang
  const awaiting = session.awaitingSince
  // Игра живёт в теме «Партия»: даже если кнопку языка нажали в General/Review,
  // повтор текущего вопроса уходит туда, где продолжается партия.
  if (topics) setThread(chatId, topics.game)
  await resumeGame(token, session)
  session.awaitingSince = awaiting // смена языка не должна обнулять таймер хода
}

/** «/play [easy|medium|hard]» → Difficulty; по умолчанию easy (канон 31). */
function parseDifficulty(args: string): Difficulty {
  const arg = args.trim().toLowerCase()
  if (arg === 'hard' || arg === 'сложно') return 'hard'
  if (arg === 'medium' || arg === 'средне') return 'medium'
  return 'easy'
}

/** Партия начата: монетка, панель груза, первый заход. */
async function startGame(
  token: string,
  chatId: number,
  lang: Lang,
  args: string,
  figures: FigureDef[],
  source: string | null = null,
): Promise<void> {
  const current = sessions.get(chatId)
  if (current && current.phase !== 'over') {
    // /play всегда начинает новую партию: старые карточки удаляются,
    // а не остаются на экране под новым ходом. Продолжить — /resume.
    await clearGameUi(token, current)
    sessions.delete(chatId)
  }
  const difficulty = parseDifficulty(args)
  const playerFirst = Math.random() < 0.5
  const session = createSession(chatId, lang, figures, difficulty, playerFirst, source)
  sessions.set(chatId, session)
  if (playerFirst) {
    await sendTransient(token, session, 'coinYou')
    await askOrder(token, session)
    return
  }
  await sendTransient(token, session, 'coinBot')
  await runBotTurn(token, session)
}

/** Ключ фазы для текста «чей ход». */
function phaseKey(session: BotSession): string {
  if (session.phase === 'you_order') return 'phaseYouOrder'
  if (session.phase === 'you_fairplay') return 'phaseYouFairPlay'
  // between the bot's move and the next request there is no figure yet:
  // "разместите ." without a number only confuses the player.
  if (!session.pendingForYou) return 'yourTurn'
  return 'phaseYouPlace'
}

/** Вернуться в незакрытую партию: повторяем ровно тот вопрос, на котором встали. */
async function resumeGame(token: string, session: BotSession): Promise<void> {
  if (session.phase === 'you_order') {
    await askOrder(token, session)
    return
  }
  if (session.phase === 'you_place') {
    await askPlacement(token, session)
    return
  }
  if (session.phase === 'you_fairplay') {
    // Вопрос fair play уже стоит в caption под картинкой груза.
    await syncMoveCard(token, session)
    markAwaiting(session)
  }
}

/**
 * Заказ груза: те же три PNG, что и на ходу, но панель figure показывает груз
 * бота — игрок видит, из чего выбирает. Номер вводится текстом; сетка кнопок
 * осталась только на старых сообщениях (a:o:), новых не отправляем.
 */
async function askOrder(token: string, session: BotSession): Promise<void> {
  await consumeOrderMessage(token, session)
  await publishImageCard(token, session)
  markAwaiting(session)
}

/** Бот выдаёт игроку фигуру и обновляет панель груза. */
async function requestFromPlayer(token: string, session: BotSession): Promise<void> {
  const next = botRequestsForYou(session)
  if (!next) {
    if (finishIfCargoExhausted(session)) await announceEnd(token, session)
    return
  }
  await askPlacement(token, session)
}

/** Сообщения после того, как груз бота уже встал (включая 44d). */
async function afterBotPlacement(
  token: string,
  session: BotSession,
  fig: { label: string },
  outcome: Extract<BotMoveOutcome, { kind: 'placed' | 'sealed' }>,
): Promise<void> {
  if (outcome.overridden) {
    await sendTransient(token, session, 'botFairPlayOverridden', { pct: outcome.pct ?? 0 })
  }
  // Ход и счёт — в caption под контейнерами, а не отдельным сообщением внизу:
  // его было не видно, пока картинка менялась наверху.
  session.lastMoveNote = t(session.lang, 'botPlaced', {
    fig: fig.label,
    notation: outcome.notation,
    score: t(session.lang, 'scoreShort', { ys: session.you.score, os: session.opp.score }),
    turn: t(session.lang, 'yourTurn'),
  })
  if (outcome.kind === 'sealed') {
    await sendTransient(token, session, 'botSealed')
    await announceEnd(token, session)
    return
  }
  if (session.phase === 'over') {
    await announceEnd(token, session)
    return
  }
  await requestFromPlayer(token, session)
}

/** Ход бота: заказанный груз встал (или ждёт вердикта), затем запрос игроку. */
async function runBotTurn(token: string, session: BotSession): Promise<void> {
  if (session.pendingForBot) {
    const fig = session.pendingForBot
    const outcome = enginePlaces(session)
    if (outcome.kind === 'pass') {
      botPasses(session) // идемпотентно: счёт 5:<opp.score> и победа игрока
      await finishGameMessages(token, session, 'botPass', { fig: fig.label })
      return
    }
    if (outcome.kind === 'fairplay_ask') {
      // Вопрос fair play уже стоит в caption под картинкой груза.
      await syncMoveCard(token, session)
      markAwaiting(session)
      return
    }
    if (outcome.kind === 'fairplay_declined') {
      await sendTransient(token, session, 'botFairPlayRejected', { pct: outcome.pct ?? 0 })
      await askOrder(token, session)
      return
    }
    await afterBotPlacement(token, session, fig, outcome)
    return
  }
  await requestFromPlayer(token, session)
}

/** Конец партии по служебной причине (пас/44d) — победитель уже в сессии. */
async function finishGameMessages(token: string, session: BotSession, key: string, params: Record<string, string | number> = {}): Promise<void> {
  session.phase = 'over'
  // Единственный вызов — пас бота: победитель игрок (движок уже выставил это,
  // но страховка не даёт старому дефолту превратить его в «моя победа»).
  if (!session.winner) session.winner = 'you'
  await send(token, session.chatId, session.lang, key, params)
  await announceEnd(token, session)
}

/**
 * Финал: нативная rich-карточка с таблицей; при отказе Bot API — полный текст.
 * Кнопки «Разбор»/реванш/канал одинаковы в обоих вариантах. Сессия остаётся
 * в store с phase 'over', пока не начнётся новая партия или /stop: из неё
 * кнопка «Разбор» собирает файл партии (session.matches).
 */
async function announceEnd(token: string, session: BotSession): Promise<void> {
  await consumeOrderMessage(token, session)
  await flushEphemeral(token, session)
  const card = finalCard(session)
  const threadId = currentThread(session.chatId)
  if (session.cargoPhotoId != null) await clearInlineKeyboard(token, session.chatId, session.cargoPhotoId)
  const sent = await sendRichMessage(token, session.chatId, card.rich_message, finalKeyboard(session.lang), threadId)
  if (!sent.ok) {
    await sendMessage(token, session.chatId, card.fallback, finalKeyboard(session.lang), threadId)
  }
}

/**
 * Кнопка «Разбор» в финале: `puzzlestow-match-bundle` из двух канонических
 * записей партии уходит документом. С темами файл ложится в тему «Разборы»
 * (архив разборов), а в текущей теме — подсказка с переходом; без тем документ
 * отправляется прямо в чат.
 */
async function sendReview(
  token: string,
  chatId: number,
  session: BotSession | undefined,
  lang: Lang,
): Promise<void> {
  // Intermediate (active game) and final (over) records are both canonical:
  // session.matches is appended on every accepted move and stored in
  // tg_bot_sessions.state, so a review file can be downloaded at any point.
  if (!session) {
    await send(token, chatId, lang, 'reviewStale')
    return
  }
  const bundle = buildReviewBundle(session.matches)
  if (!bundle) {
    await send(token, chatId, lang, 'reviewUnavailable')
    return
  }
  const bytes = new TextEncoder().encode(reviewDocumentText(bundle))
  const fileName = reviewFileName(bundle)
  const caption = t(lang, 'reviewCaption', { date: reviewDate(bundle) })
  const topics = chatTopics.get(chatId)
  const targetThread = topics ? topics.review : currentThread(chatId)
  const sent = await sendDocument(token, chatId, bytes, fileName, caption, reviewKeyboard(lang), targetThread)
  if (!sent.ok) {
    await send(token, chatId, lang, 'errorRetry')
    return
  }
  if (topics && currentThread(chatId) !== topics.review) {
    await send(token, chatId, lang, 'reviewSentToTopic', {}, reviewTopicKeyboard(lang, topics.review))
  }
}

/** Фаза you_order: игрок заказывает фигуру боту. */
async function orderFigure(token: string, session: BotSession, figureId: number): Promise<void> {
  const order = checkPlayerOrder(session, figureId)
  if (!order.ok) {
    // 'bad' = вне диапазона 1–27, 'used' = в диапазоне, но уже отправлена.
    // Раньше оба случая давали «уже отгружена» — 87 выглядело как реальный номер.
    await sendTransient(token, session, order.kind === 'bad' ? 'orderBad' : 'orderUsed', { fig: figureId })
    return
  }
  await consumeOrderMessage(token, session)
  acceptPlayerOrder(session, order.figure)
  await runBotTurn(token, session)
}

/** Фаза you_fairplay: вердикт по навесу бота. */
async function applyFairPlay(token: string, session: BotSession, approve: boolean): Promise<void> {
  const fig = session.pendingForBot
  const outcome = respondToBotFairPlay(session, approve)
  await syncMoveCard(token, session)
  if (outcome.kind === 'fairplay_declined') {
    await sendTransient(token, session, 'botFairPlayRejected', { pct: outcome.pct ?? 0 })
    await askOrder(token, session)
    return
  }
  if (outcome.kind !== 'placed' && outcome.kind !== 'sealed') return
  if (fig) await afterBotPlacement(token, session, fig, outcome)
}

/** Фаза you_place: игрок размещает выданную фигуру. */
async function handlePlayerPlacement(token: string, session: BotSession, raw: string): Promise<void> {
  const fig = session.pendingForYou
  if (!fig) return
  const candidates = parsePlacement(raw, fig, session.rows)
  if (candidates.length === 0) {
    // Частая опечатка: переставлены точки, буквы рядов или колонки
    // (24F10E12 вместо 24E10F12). Подсказываем каноническую нотацию,
    // но сами её не применяем — игрок отправляет её следующим сообщением.
    const suggestion = suggestNotationFix(raw, fig, session.rows)
    if (suggestion) {
      await sendTransient(token, session, 'notationFix', {
        given: raw.trim().toUpperCase(),
        fig: fig.label,
        suggested: suggestion,
        hint: t(session.lang, 'placementHint'),
      })
      return
    }
    await sendTransient(token, session, 'unknown')
    return
  }
  await applyPlacementOutcome(token, session, playerPlaces(session, candidates), 'text')
}

/**
 * Один и тот же вердикт для текстового хода и тапа по виджету. Источник нужен
 * только для ошибки: в виджете она пишется в chat_data, в чат уходит полный текст.
 */
async function applyPlacementOutcome(
  token: string,
  session: BotSession,
  outcome: PlayerMoveOutcome,
  source: 'text' | 'widget' | 'inline',
): Promise<void> {
  if (outcome.kind === 'unparsed') return
  const lang = session.lang
  if (outcome.kind === 'rejected') {
    // Движок отдаёт причину на английском — игрок должен видеть её на своём языке.
    const reason = localizeReason(lang, outcome.reason)
    if (source === 'widget') await syncMoveCard(token, session, reason, source)
    await sendTransient(token, session, 'rejected', { reason })
    return
  }
  if (outcome.kind === 'fairplay_declined') {
    if (source === 'widget') {
      await syncMoveCard(token, session, t(lang, 'fairPlayDeclined', { pct: outcome.pct }), source)
    }
    await sendTransient(token, session, 'fairPlayDeclined', { pct: outcome.pct })
    return
  }
  if (outcome.overridden) {
    await sendTransient(token, session, 'playerFairPlayOverridden', { pct: outcome.pct ?? 0 })
  }
  if (outcome.sealsExit) {
    await syncMoveCard(token, session, null, source)
    await sendTransient(token, session, 'exitSealedYou')
    await announceEnd(token, session)
    return
  }
  await syncMoveCard(token, session, null, source)
  await sendTransient(token, session, 'placed', {
    notation: outcome.notation,
    score: scoreLine(lang, session),
  })
  if (session.phase === 'over') {
    await announceEnd(token, session)
    return
  }
  await askOrder(token, session)
}

/** Пас игрока («пас» / «pass» / «сдаюсь»). */
function isPass(raw: string): boolean {
  // \b в JS ASCII-only и не срабатывает после кириллицы — явный конец слова.
  return /^(пас|pass|сдаюсь|здаюся)(?=\s|$)/i.test(raw.trim())
}

/** Вердикт по навесу бота: только «да» / «нет» на трёх языках бота. */
function parseFairPlayReply(raw: string): boolean | null {
  const s = raw.trim().toLowerCase()
  if (/^(да|так|yes|ок|ok|соглас|згод)/.test(s)) return true
  if (/^(нет|no|не|отклон|адхіл)/.test(s)) return false
  return null
}

/** Один текстовый апдейт → одна маршрутизация. Сессия уже загружена. */
async function routeUpdateCore(
  token: string,
  upd: TgUpdate,
  figures: FigureDef[],
  topicStore: BotTopicStore,
): Promise<void> {
  const msg = upd.message
  if (!msg?.text || !msg.chat) return
  const chatId = msg.chat.id
  const lang = effectiveLang(chatId, pickLang(msg.from?.language_code))
  const raw = msg.text.trim()
  const session = sessions.get(chatId)

  if (raw.startsWith('/start')) {
    const topics = await ensureTopics(token, chatId, lang, topicStore)
    // ?startapp=CODE is delivered as /start CODE when the client has no Mini App.
    // Never drop the guest into the bot game menu: hand them the PvP app button.
    const pvpCode = parsePvpInvite(raw)
    if (pvpCode) {
      // Отвечаем в той же теме, откуда пришёл /start CODE (или в General, если
      // клиент скрыл сайдбар тем). Принудительный перевод в topics.game прятал
      // кнопку Mini App в невидимую тему — приглашённый не видел её и был
      // вынужден вручную /pvp и вводить код.
      await sendMessage(
        token,
        chatId,
        t(lang, 'pvpInvite', { code: pvpCode }),
        pvpInviteKeyboard(lang, pvpCode),
        currentThread(chatId),
      )
      return
    }
    const payload = parseStartPayload(raw)
    if (payload) {
      // Пост канала ведёт в тему контента, а не в игру: оттуда — кнопкой «Играть».
      if (topics) setThread(chatId, payload.kind === 'review' ? topics.review : topics.daily)
      const source = formatStartPayload(payload)
      const answer = `${payloadAnswer(payload, figures, lang)}\n\n${t(lang, 'sourceNote', { source })}`
      await sendMessage(token, chatId, answer, channelSourceKeyboard(lang, source), currentThread(chatId))
      return
    }
    if (topics) {
      const thread = currentThread(chatId)
      if (thread != null && thread !== topics.game) {
        await redirectToGameTopic(token, chatId, lang)
        return
      }
      if (thread == null) {
        // Клиент скрыл сайдбар тем: /start пришёл без message_thread_id.
        // Пишем в General и даём кнопку, иначе ответ уйдёт в невидимую тему.
        setThread(chatId, null)
        await sendMessage(
          token,
          chatId,
          `${t(lang, 'welcome', { name: msg.from?.first_name ?? 'loader' })}\n\n${t(lang, 'topicHiddenHint')}`,
          menuKeyboard(lang, topics.game),
        )
        return
      }
      setThread(chatId, topics.game)
    }
    await sendMessage(
      token,
      chatId,
      t(lang, 'welcome', { name: msg.from?.first_name ?? 'loader' }),
      menuKeyboard(lang),
      currentThread(chatId),
    )
    return
  }
  if (raw.startsWith('/help')) return send(token, chatId, lang, 'help')
  if (raw.startsWith('/resume')) {
    if (!session || session.phase === 'over') return send(token, chatId, lang, 'noSession')
    await resumeGame(token, session)
    return
  }
  if (raw.startsWith('/lang') || raw === '🌐 Язык' || raw === '🌐 Мова' || raw === '🌐 Language') {
    return send(token, chatId, lang, 'langPrompt', {}, langKeyboard(lang))
  }
  if (raw.startsWith('/rules') || raw === 'ℹ️ Правила') return send(token, chatId, lang, 'rules')
  if (raw.startsWith('/notation') || raw === '⌨️ Нотация') return send(token, chatId, lang, 'notation')
  if (raw.startsWith('/review')) {
    await sendReview(token, chatId, session, lang)
    return
  }
  if (raw.startsWith('/pvp')) return send(token, chatId, lang, 'pvpIntro', {}, pvpKeyboard(lang))
  if (raw.startsWith('/play') || raw === '🎮 Партия' || raw === '🎮 Game' || raw === '🎮 Партыя') {
    const topics = chatTopics.get(chatId)
    if (topics && currentThread(chatId) != null && currentThread(chatId) !== topics.game) {
      await redirectToGameTopic(token, chatId, lang)
      return
    }
    await startGame(token, chatId, lang, raw.replace(/^\/play\s*/i, ''), figures)
    return
  }
  if (raw.startsWith('/stop')) {
    const active = sessions.get(chatId)
    if (active) await consumeOrderMessage(token, active)
    sessions.delete(chatId)
    return send(token, chatId, lang, 'stopped')
  }
  const topics = chatTopics.get(chatId)
  if (topics && currentThread(chatId) != null && currentThread(chatId) !== topics.game) {
    await redirectToGameTopic(token, chatId, lang)
    return
  }
  if (raw.startsWith('/cargo') || raw === '📦 Груз') {
    if (!session || session.phase === 'over') return send(token, chatId, lang, 'cargoNoGame')
    return publishCargoPanel(token, session)
  }
  if (raw.startsWith('/status')) {
    if (!session || session.phase === 'over') return send(token, chatId, lang, 'noSession')
    return send(token, chatId, lang, 'statusLine', {
      ys: session.you.score,
      os: session.opp.score,
      phase: t(lang, phaseKey(session), { fig: session.pendingForYou?.label ?? '' }),
    })
  }

  if (!session) return send(token, chatId, lang, 'noSession')
  if (session.phase === 'over') return send(token, chatId, lang, 'playOver')

  if (session.phase === 'you_fairplay') {
    const verdict = parseFairPlayReply(raw)
    if (verdict === null) return send(token, chatId, lang, 'fairPlayAnswerBad')
    return applyFairPlay(token, session, verdict)
  }

  if (session.phase === 'you_order') {
    if (isPass(raw)) return send(token, chatId, lang, 'unknown')
    // Только номер целиком (допускаем ведущий ноль: 01 = 1). «16abc» и «168»
    // не должны молча превращаться в заказ 16.
    const m = raw.trim().match(/^0?\d{1,2}$/)
    if (!m) return send(token, chatId, lang, 'orderBad')
    return orderFigure(token, session, parseInt(m[0], 10))
  }
  // Голый номер на ходе — частая ошибка: игрок называет фигуру вместо
  // нотации. Обычный «не понял» тут бесполезен: подсказываем, что ждём именно
  // нотацию и для какой фигуры (в том числе если номер перепутан).
  if (session.phase === 'you_place') {
    const onlyNumber = raw.trim().match(/^0?\d{1,2}$/)
    if (onlyNumber) {
      const given = parseInt(onlyNumber[0], 10)
      const fig = session.pendingForYou
      return sendTransient(token, session, fig && given !== fig.id ? 'figureWrong' : 'figureNumberOnly', {
        fig: fig?.label ?? '',
        given: String(given),
        hint: t(lang, 'placementHint'),
      })
    }
  }
  if (isPass(raw)) {
    playerPasses(session)
    await send(token, session.chatId, session.lang, 'playerPass', { fig: session.pendingForYou?.label ?? '' })
    await announceEnd(token, session)
    return
  }
  return handlePlayerPlacement(token, session, raw)
}

/**
 * Один колбэк → одно действие. Ответ на callback_query отправляется всегда:
 * иначе у игрока навсегда крутится спиннер. Отработавшая клавиатура снимается,
 * чтобы старая сетка не выглядела рабочей.
 */
async function routeCallback(
  token: string,
  cb: TgCallbackQuery,
  figures: FigureDef[],
  langStore: BotLangStore,
): Promise<void> {
  await answerCallbackQuery(token, cb.id)
  const chatId = cb.message?.chat.id
  if (chatId == null) return
  const messageId = cb.message?.message_id
  const session = sessions.get(chatId)
  const lang = effectiveLang(chatId, session?.lang ?? pickLang(cb.from?.language_code))
  const topics = chatTopics.get(chatId)
  const action = parseCallback(cb.data)
  // Язык — глобальная настройка чата: доступен из любой темы, включая General.
  if (action.kind === 'langOpen') {
    await send(token, chatId, lang, 'langPrompt', {}, langKeyboard(lang))
    return
  }
  if (action.kind === 'langSet') {
    await setLanguage(token, chatId, messageId ?? null, action.lang, langStore)
    return
  }
  // «Разбор» в финале доступен из любой темы: файл партии уходит в «Разборы».
  if (action.kind === 'review') {
    await sendReview(token, chatId, session, lang)
    return
  }
  // Кнопка «Играть» из поста канала: переносим игру в тему «Партия» и
  // сохраняем источник в сессии, чтобы видеть, какой формат приводит игроков.
  if (action.kind === 'play' && action.source && topics) setThread(chatId, topics.game)
  if (topics && currentThread(chatId) != null && currentThread(chatId) !== topics.game) {
    await redirectToGameTopic(token, chatId, lang)
    return
  }

  const dropKeyboard = async (): Promise<void> => {
    if (messageId != null) await clearInlineKeyboard(token, chatId, messageId)
  }

  switch (action.kind) {
    case 'play':
      await startGame(token, chatId, lang, '', figures, action.source ?? null)
      return
    case 'again':
      await startGame(token, chatId, lang, '', figures)
      return
    case 'rules':
      await send(token, chatId, lang, 'rules')
      return
    case 'notation':
      await send(token, chatId, lang, 'notation')
      return
    case 'cargo':
      if (!session || session.phase === 'over') {
        await send(token, chatId, lang, 'cargoNoGame')
        return
      }
      await publishCargoPanel(token, session)
      return
    case 'status':
      if (!session || session.phase === 'over') {
        await send(token, chatId, lang, 'noSession')
        return
      }
      await send(token, chatId, lang, 'statusLine', {
        ys: session.you.score,
        os: session.opp.score,
        phase: t(lang, phaseKey(session), { fig: session.pendingForYou?.label ?? '' }),
      })
      return
    case 'resume':
      if (!session || session.phase === 'over') {
        await send(token, chatId, lang, 'noSession')
        return
      }
      await dropKeyboard()
      await resumeGame(token, session)
      return
    case 'restart':
      if (session) await clearGameUi(token, session)
      sessions.delete(chatId)
      await startGame(token, chatId, lang, '', figures)
      return
    case 'order':
      if (!session || session.phase !== 'you_order') {
        await send(token, chatId, lang, 'staleButton')
        return
      }
      await dropKeyboard()
      await orderFigure(token, session, action.figureId)
      return
    case 'fbRow':
    case 'fbRot':
    case 'fbBack':
      if (!session || session.phase !== 'you_place' || messageId == null) {
        await send(token, chatId, lang, 'staleButton')
        return
      }
      if (action.kind === 'fbRow') session.fallbackRow = action.row
      if (action.kind === 'fbRot') session.fallbackQ = action.q
      if (action.kind === 'fbBack') {
        session.fallbackRow = null
        session.fallbackQ = 0
      }
      await editMessageReplyMarkup(token, chatId, messageId, placeKeyboard(lang, fallbackState(session)))
      return
    case 'fbCol':
      if (!session || session.phase !== 'you_place' || session.fallbackRow == null || !session.pendingForYou) {
        await send(token, chatId, lang, 'staleButton')
        return
      }
      {
        const cells = anchorPlacement(session.pendingForYou, session.fallbackQ, {
          r: session.fallbackRow,
          c: action.col,
        })
        session.fallbackRow = null
        session.fallbackQ = 0
        await dropKeyboard()
        await applyPlacementOutcome(token, session, playerPlaces(session, [cells]), 'inline')
      }
      return
    case 'fair':
      if (!session || session.phase !== 'you_fairplay') {
        await send(token, chatId, lang, 'staleButton')
        return
      }
      await dropKeyboard()
      await applyFairPlay(token, session, action.approve)
      return
    default:
      return
  }
}

/**
 * Bot API 10.4: один запрос из виджета = одно действие. Отвечаем всегда —
 * иначе promise в виджете висит до TIMEOUT. Игровые правила не доверяются
 * клиенту: тап превращается в те же Cells, что и строгая нотация.
 */
async function routeWidgetQuery(token: string, query: TgWidgetQuery): Promise<void> {
  await answerWidgetQuery(token, query.id)
  const chatId = query.chat?.id ?? query.from?.id
  if (chatId == null) return
  const session = sessions.get(chatId)
  if (!session || session.phase === 'over') return
  if (
    session.widgetMessageId != null &&
    query.message_id != null &&
    query.message_id !== session.widgetMessageId
  ) {
    return // старый виджет больше не активен
  }
  const req = decodeWidgetRequest(query.data)
  if (!req) return
  const lang = session.lang

  if (req.kind === 'place') {
    const fig = session.pendingForYou
    if (session.phase !== 'you_place' || !fig) return
    const cells = anchorPlacement(fig, req.q, { r: req.r, c: req.c })
    await applyPlacementOutcome(token, session, playerPlaces(session, [cells]), 'widget')
    return
  }
  if (req.kind === 'fair') {
    if (session.phase !== 'you_fairplay') return
    await applyFairPlay(token, session, req.approve)
    return
  }
  if (req.kind === 'pass') {
    await send(token, chatId, lang, 'widgetPassHint')
    return
  }
  if (req.kind === 'refresh') {
    await syncMoveCard(token, session)
    return
  }
  if (session.widgetMessageId == null) return
  const state = stateFromSession(session)
  if (req.kind === 'rotate') state.q = req.q
  if (req.kind === 'undo') {
    state.q = 0
    state.error = null
  }
  await editMessageWidgetData(token, chatId, session.widgetMessageId, encodeWidgetState(state))
}

// ── Чат обсуждения (@puzzlestow_chat) ────────────────────────────────────────
// Группа — не игровая сессия: у неё нет тем, груза и хода. Здесь бот только
// читает нотацию и даёт ссылку в личку. Кнопки — URL-only, иначе callback_query
// из чата попадёт в игровой роутер и попытается управлять чужой партией.

const CHAT_ROWS = 11

function isGroupChat(chat: TgChat | undefined): boolean {
  return chat?.type === 'group' || chat?.type === 'supergroup'
}

/** Похоже на нотацию: «24e10f12», «7B9C10» — остальные сообщения не трогаем. */
function looksLikeNotation(raw: string): boolean {
  return /^\d{1,2}\s*[A-Ka-kА-КИа-ки]\s*\d{1,2}/.test(raw.trim())
}

async function chatLang(langStore: BotLangStore, chatId: number, code?: string): Promise<Lang> {
  return (await langStore.load(chatId)) ?? pickLang(code)
}

/** Прочитать нотацию из чата: проверить точки и назвать фигуру. Легальность
 * хода на доске здесь не оценивается — доски в чате нет. */
const CHAT_HOMOGLYPHS: Record<string, string> = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', К: 'K' }

async function answerChatNotation(token: string, msg: TgMessage, lang: Lang): Promise<void> {
  const raw = msg.text!.trim().toUpperCase().replace(/[АВСЕНК]/g, (ch) => CHAT_HOMOGLYPHS[ch] ?? ch)
  const parsed = parseNotation(raw, CHAT_ROWS)
  if ('error' in parsed) return sendChatHint(token, msg.chat.id, lang)
  const fig = allFigures.find((f) => f.id === parsed.figureId)
  if (!fig) return sendChatHint(token, msg.chat.id, lang)

  const fix = suggestNotationFix(raw, fig, CHAT_ROWS)
  if (fix) {
    await sendMessage(
      token,
      msg.chat.id,
      t(lang, 'chatNotationFix', { fig: fig.id, suggestion: fix }),
      chatKeyboard(lang),
    )
    return
  }
  if (parsePlacement(raw, fig, CHAT_ROWS).length === 0) return sendChatHint(token, msg.chat.id, lang)
  const [first] = parsed.points
  const second = parsed.points[1] ?? first
  await sendMessage(
    token,
    msg.chat.id,
    t(lang, 'chatNotationOk', {
      fig: fig.id,
      p1: formatPoint(first.r, first.c, CHAT_ROWS),
      p2: formatPoint(second.r, second.c, CHAT_ROWS),
    }),
    chatKeyboard(lang),
  )
}

async function sendChatHint(token: string, chatId: number, lang: Lang): Promise<void> {
  await sendMessage(token, chatId, t(lang, 'chatNotationUnknown', { hint: t(lang, 'moveCardNotation') }))
}

async function routeChatMessage(token: string, msg: TgMessage, langStore: BotLangStore): Promise<void> {
  const chatId = msg.chat.id
  const lang = await chatLang(langStore, chatId, msg.from?.language_code)
  const raw = msg.text?.trim() ?? ''
  if (!raw) return
  if (/^\/(start|play)\b/i.test(raw) || /^(🎮\s*)?(Партия|Game|Партыя)$/i.test(raw)) {
    await sendMessage(token, chatId, t(lang, 'chatWelcome'), chatKeyboard(lang))
    return
  }
  if (/^\/rules\b/i.test(raw)) {
    await sendMessage(token, chatId, t(lang, 'rules'))
    return
  }
  if (/^\/help\b/i.test(raw)) {
    await sendMessage(token, chatId, t(lang, 'chatHelp'), chatKeyboard(lang))
    return
  }
  if (looksLikeNotation(raw)) await answerChatNotation(token, msg, lang)
}

async function routeChatMembership(token: string, member: TgChatMemberUpdate, langStore: BotLangStore): Promise<void> {
  if (!isGroupChat(member.chat)) return
  if (member.new_status !== 'member' && member.new_status !== 'administrator') return
  const lang = await chatLang(langStore, member.chat.id, member.from?.language_code)
  await sendMessage(token, member.chat.id, t(lang, 'chatJoined'), chatKeyboard(lang))
}

/**
 * Публичная точка входа. Один и тот же код работает в локальном polling и в
 * вебхуке: перед апдейтом сессия поднимается из store, после — сохраняется
 * (или удаляется, если партия закончилась / игрок нажал /stop).
 */
export async function routeUpdate(token: string, upd: TgUpdate, deps: RouteDeps): Promise<void> {
  widgetsEnabled = deps.widgets === true
  allFigures = deps.figures
  const langStore = deps.langs ?? defaultLangStore
  if (upd.my_chat_member) {
    await routeChatMembership(token, upd.my_chat_member, langStore)
    return
  }
  if (upd.message && isGroupChat(upd.message.chat)) {
    await routeChatMessage(token, upd.message, langStore)
    return
  }
  const chatId =
    upd.message?.chat?.id ??
    upd.callback_query?.message?.chat.id ??
    upd.widget_query?.chat?.id ??
    upd.widget_query?.from?.id
  const topicStore = deps.topics ?? new MemoryTopicStore()
  const incomingThread = upd.message?.message_thread_id ?? upd.callback_query?.message?.message_thread_id ?? null
  if (chatId != null) {
    const lang = await langStore.load(chatId)
    if (lang) updateLangs.set(chatId, lang)
    else updateLangs.delete(chatId)
    const stored = await deps.store.load(chatId)
    // Тёплый изолят Edge Function живёт между апдейтами: если в store сессии нет
    // (/stop, финал, сброс), память процесса обязана это повторить, иначе бот
    // продолжит партию, которой уже нет.
    if (stored) sessions.set(chatId, stored)
    else sessions.delete(chatId)

    // Чистим диалоговый мусор прошлого апдейта: подтверждения и монетку.
    // В фокусе остаются три PNG-карточки и актуальный вопрос.
    const active = sessions.get(chatId)
    if (active) await flushEphemeral(token, active)

    const storedTopics = await topicStore.load(chatId)
    if (storedTopics) chatTopics.set(chatId, storedTopics)
    else chatTopics.delete(chatId)
    setThread(chatId, incomingThread)
  }
  try {
    if (upd.widget_query) await routeWidgetQuery(token, upd.widget_query)
    else if (upd.callback_query) await routeCallback(token, upd.callback_query, deps.figures, langStore)
    else await routeUpdateCore(token, upd, deps.figures, topicStore)
  } finally {
    if (chatId != null) {
      const after = sessions.get(chatId)
      if (after) await deps.store.save(after)
      else await deps.store.remove(chatId)
    }
  }
}
