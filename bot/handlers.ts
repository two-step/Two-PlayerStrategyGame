// ── Маршрутизация сообщений и нажатий бота ───────────────────────────────────
// Назначение: один routeUpdate на апдейт — команды, текстовые алиасы кнопок,
// inline-кнопки (callback_query) и игровой текст по фазе сессии.
// Состояние — Map по chatId; перед апдейтом сессия поднимается из store, после —
// сохраняется (общий путь для long polling и вебхука).
// Инварианты: ни один обработчик не бросает; ошибки — сообщение в чат.
// Фаза A интерфейса: главные действия — inline-кнопки, текст остаётся запасным.

import {
  answerCallbackQuery,
  clearInlineKeyboard,
  createForumTopic,
  deleteForumTopic,
  editMessageText,
  sendMessage,
  sendRichMessage,
  type TgCallbackQuery,
  type TgUpdate,
} from './api.ts'
import { formatStartPayload, parseStartPayload, payloadAnswer } from './channel.ts'
import type { BotSessionStore } from './sessionStore.ts'
import {
  acceptPlayerOrder,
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
} from './game.ts'
import { pickLang, t, type Lang } from './i18n.ts'
import {
  activeGameKeyboard,
  channelSourceKeyboard,
  fairPlayKeyboard,
  finalKeyboard,
  gameTopicKeyboard,
  menuKeyboard,
  orderKeyboard,
  parseCallback,
  placeKeyboard,
} from './keyboards.ts'
import { parsePlacement } from './parse.ts'
import { finalCard } from './rich.ts'
import { renderCargoPanel, renderContainer } from './render.ts'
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
}

const sessions = new Map<number, BotSession>()
/** Активная тема чата в текущем апдейте. null = обычный чат без тем. */
const threads = new Map<number, number | null>()
/** Три темы пользователя, уже загруженные из хранилища. */
const chatTopics = new Map<number, BotTopics>()

function currentThread(chatId: number): number | null {
  return threads.get(chatId) ?? null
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
  return sendMessage(token, chatId, t(lang, key, params), markup, currentThread(chatId)).then(() => undefined)
}

/** Игра идёт только в теме «Партия»; оттуда даём кнопку-переход. */
async function redirectToGameTopic(token: string, chatId: number, lang: Lang): Promise<void> {
  const topics = chatTopics.get(chatId)
  if (!topics) return
  await send(token, chatId, lang, 'topicGameOnly', {}, gameTopicKeyboard(lang, topics.game))
}

/** Панель груза игрока: создать при старте партии, дальше только править. */
async function publishCargoPanel(token: string, session: BotSession): Promise<void> {
  const usedIds = new Set<number>()
  for (let id = 1; id <= 27; id++) {
    if (!session.you.available.has(id)) usedIds.add(id)
  }
  const availableFigures = [...session.you.available.values()].sort((a, b) => a.id - b.id)
  const text = t(session.lang, 'cargoPanel', {
    left: session.you.available.size,
    list: renderCargoPanel(27, usedIds, availableFigures),
  })
  const existing = session.cargoPanelMessageId
  if (existing) {
    const edited = await editMessageText(token, session.chatId, existing, text)
    if (edited.ok) return
  }
  const sent = await sendMessage(token, session.chatId, text, undefined, currentThread(session.chatId))
  if (sent.ok && sent.data) session.cargoPanelMessageId = sent.data.message_id
}

/** Строка счёта + текущая фаза. */
function scoreLine(lang: Lang, session: BotSession): string {
  return t(lang, 'statusLine', {
    ys: session.you.score,
    os: session.opp.score,
    phase: t(lang, phaseKey(session), { fig: session.pendingForYou?.label ?? '' }),
  })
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
    // Не тупик: игрок выбирает — продолжить начатое или начать заново.
    await send(
      token,
      chatId,
      lang,
      'playActive',
      { phase: t(lang, phaseKey(current), { fig: current.pendingForYou?.label ?? '' }) },
      activeGameKeyboard(lang),
    )
    return
  }
  const difficulty = parseDifficulty(args)
  const playerFirst = Math.random() < 0.5
  const session = createSession(chatId, lang, figures, difficulty, playerFirst, source)
  sessions.set(chatId, session)
  await publishCargoPanel(token, session)
  if (playerFirst) {
    await send(token, chatId, lang, 'coinYou')
    await askOrder(token, session)
    return
  }
  await send(token, chatId, lang, 'coinBot')
  await runBotTurn(token, session)
}

/** Ключ фазы для текста «чей ход». */
function phaseKey(session: BotSession): string {
  if (session.phase === 'you_order') return 'phaseYouOrder'
  if (session.phase === 'you_fairplay') return 'phaseYouFairPlay'
  return 'phaseYouPlace'
}

/** Вернуться в незакрытую партию: повторяем ровно тот вопрос, на котором встали. */
async function resumeGame(token: string, session: BotSession): Promise<void> {
  if (session.phase === 'you_order') {
    await askOrder(token, session)
    return
  }
  if (session.phase === 'you_place') {
    const fig = session.pendingForYou
    if (!fig) return
    await publishCargoPanel(token, session)
    await send(token, session.chatId, session.lang, 'yourCargo', { fig: fig.label, size: fig.size }, placeKeyboard(session.lang))
    markAwaiting(session)
    return
  }
  if (session.phase === 'you_fairplay') {
    const fig = session.pendingForBot
    const pct = Math.round((session.pendingBotFairPlay?.ratio ?? 0) * 100)
    await send(
      token,
      session.chatId,
      session.lang,
      'botFairPlayAsk',
      { fig: fig?.label ?? '', pct },
      fairPlayKeyboard(session.lang),
    )
    markAwaiting(session)
  }
}

/** Заказ груза: сетка 27 номеров, отгруженные помечены «·». */
async function askOrder(token: string, session: BotSession): Promise<void> {
  const available = new Set(session.opp.available.keys())
  await send(token, session.chatId, session.lang, 'youOrder', {}, orderKeyboard(available))
  markAwaiting(session)
}

/** Бот выдаёт игроку фигуру и обновляет панель груза. */
async function requestFromPlayer(token: string, session: BotSession): Promise<void> {
  const next = botRequestsForYou(session)
  if (!next) {
    if (finishIfCargoExhausted(session)) await announceEnd(token, session)
    return
  }
  await publishCargoPanel(token, session)
  await send(token, session.chatId, session.lang, 'yourCargo', { fig: next.label, size: next.size }, placeKeyboard(session.lang))
  markAwaiting(session)
}

/** Сообщения после того, как груз бота уже встал (включая 44d). */
async function afterBotPlacement(
  token: string,
  session: BotSession,
  fig: { label: string },
  outcome: Extract<BotMoveOutcome, { kind: 'placed' | 'sealed' }>,
): Promise<void> {
  if (outcome.overridden) {
    await send(token, session.chatId, session.lang, 'botFairPlayOverridden', { pct: outcome.pct ?? 0 })
  }
  await send(token, session.chatId, session.lang, 'botPlaced', {
    fig: fig.label,
    notation: outcome.notation,
    score: scoreLine(session.lang, session),
    board: renderContainer(session.opp.filled, session.rows),
  })
  if (outcome.kind === 'sealed') {
    await send(token, session.chatId, session.lang, 'botSealed')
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
      await finishGameMessages(token, session, 'botPass', { fig: fig.label })
      return
    }
    if (outcome.kind === 'fairplay_ask') {
      await send(
        token,
        session.chatId,
        session.lang,
        'botFairPlayAsk',
        { fig: fig.label, pct: outcome.pct ?? 0 },
        fairPlayKeyboard(session.lang),
      )
      markAwaiting(session)
      return
    }
    if (outcome.kind === 'fairplay_declined') {
      await send(token, session.chatId, session.lang, 'botFairPlayRejected', { pct: outcome.pct ?? 0 })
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
  if (!session.winner) session.winner = 'opp'
  await send(token, session.chatId, session.lang, key, params)
  await announceEnd(token, session)
}

/**
 * Финал: нативная rich-карточка с таблицей; при отказе Bot API — полный текст.
 * Кнопки реванша/канала остаются теми же в обоих вариантах; сессия удаляется.
 */
async function announceEnd(token: string, session: BotSession): Promise<void> {
  const card = finalCard(session)
  const threadId = currentThread(session.chatId)
  const sent = await sendRichMessage(token, session.chatId, card.rich_message, finalKeyboard(session.lang), threadId)
  if (!sent.ok) {
    await sendMessage(token, session.chatId, card.fallback, finalKeyboard(session.lang), threadId)
  }
  sessions.delete(session.chatId)
}

/** Фаза you_order: игрок заказывает фигуру боту. */
async function orderFigure(token: string, session: BotSession, figureId: number): Promise<void> {
  const order = checkPlayerOrder(session, figureId)
  if (!order.ok) {
    await send(token, session.chatId, session.lang, 'orderUsed', { fig: figureId })
    return
  }
  acceptPlayerOrder(session, order.figure)
  await runBotTurn(token, session)
}

/** Фаза you_fairplay: вердикт по навесу бота. */
async function applyFairPlay(token: string, session: BotSession, approve: boolean): Promise<void> {
  const fig = session.pendingForBot
  const outcome = respondToBotFairPlay(session, approve)
  if (outcome.kind === 'fairplay_declined') {
    await send(token, session.chatId, session.lang, 'botFairPlayRejected', { pct: outcome.pct ?? 0 })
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
    await send(token, session.chatId, session.lang, 'unknown')
    return
  }
  const outcome = playerPlaces(session, candidates)
  if (outcome.kind === 'unparsed') return
  if (outcome.kind === 'rejected') {
    await send(token, session.chatId, session.lang, 'rejected', { reason: outcome.reason })
    return
  }
  if (outcome.kind === 'fairplay_declined') {
    await send(token, session.chatId, session.lang, 'fairPlayDeclined', { pct: outcome.pct })
    return
  }
  if (outcome.overridden) {
    await send(token, session.chatId, session.lang, 'playerFairPlayOverridden', { pct: outcome.pct ?? 0 })
  }
  if (outcome.sealsExit) {
    await send(token, session.chatId, session.lang, 'exitSealedYou')
    await announceEnd(token, session)
    return
  }
  await send(token, session.chatId, session.lang, 'placed', {
    notation: outcome.notation,
    score: scoreLine(session.lang, session),
    board: renderContainer(session.you.filled, session.rows),
  })
  await publishCargoPanel(token, session)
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
  const lang = pickLang(msg.from?.language_code)
  const raw = msg.text.trim()
  const session = sessions.get(chatId)

  if (raw.startsWith('/start')) {
    const topics = await ensureTopics(token, chatId, lang, topicStore)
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
      if (currentThread(chatId) != null && currentThread(chatId) !== topics.game) {
        await redirectToGameTopic(token, chatId, lang)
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
  if (raw.startsWith('/rules') || raw === 'ℹ️ Правила') return send(token, chatId, lang, 'rules')
  if (raw.startsWith('/notation') || raw === '⌨️ Нотация') return send(token, chatId, lang, 'notation')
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
    const m = raw.match(/\d{1,2}/)
    if (!m) return send(token, chatId, lang, 'orderBad')
    return orderFigure(token, session, parseInt(m[0], 10))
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
async function routeCallback(token: string, cb: TgCallbackQuery, figures: FigureDef[]): Promise<void> {
  await answerCallbackQuery(token, cb.id)
  const chatId = cb.message?.chat.id
  if (chatId == null) return
  const messageId = cb.message?.message_id
  const session = sessions.get(chatId)
  const lang = session?.lang ?? pickLang(cb.from?.language_code)
  const topics = chatTopics.get(chatId)
  const action = parseCallback(cb.data)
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
 * Публичная точка входа. Один и тот же код работает в локальном polling и в
 * вебхуке: перед апдейтом сессия поднимается из store, после — сохраняется
 * (или удаляется, если партия закончилась / игрок нажал /stop).
 */
export async function routeUpdate(token: string, upd: TgUpdate, deps: RouteDeps): Promise<void> {
  const chatId = upd.message?.chat?.id ?? upd.callback_query?.message?.chat.id
  const topicStore = deps.topics ?? new MemoryTopicStore()
  const incomingThread = upd.message?.message_thread_id ?? upd.callback_query?.message?.message_thread_id ?? null
  if (chatId != null) {
    const stored = await deps.store.load(chatId)
    // Тёплый изолят Edge Function живёт между апдейтами: если в store сессии нет
    // (/stop, финал, сброс), память процесса обязана это повторить, иначе бот
    // продолжит партию, которой уже нет.
    if (stored) sessions.set(chatId, stored)
    else sessions.delete(chatId)

    const storedTopics = await topicStore.load(chatId)
    if (storedTopics) chatTopics.set(chatId, storedTopics)
    else chatTopics.delete(chatId)
    setThread(chatId, incomingThread)
  }
  try {
    if (upd.callback_query) await routeCallback(token, upd.callback_query, deps.figures)
    else await routeUpdateCore(token, upd, deps.figures, topicStore)
  } finally {
    if (chatId != null) {
      const after = sessions.get(chatId)
      if (after) await deps.store.save(after)
      else await deps.store.remove(chatId)
    }
  }
}
