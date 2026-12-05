// ── Маршрутизация сообщений бота ─────────────────────────────────────────────
// Назначение: один routeUpdate на апдейт: команды, кнопки reply-клавиатуры
// («📦 Груз» и пр. — Telegram не даёт кастомную подпись у кнопки меню, см.
// ревью v0.2 §3.2), игровой текст по фазе сессии. Состояние — Map по chatId
// (MVP: одна сессия на чат, персистентность между перезапусками не требуется).
// Инварианты: ни один обработчик не бросает; ошибки — сообщение в чат.

import { editMessageText, sendMessage, type TgUpdate } from './api.ts'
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
  resultKey,
  type BotMoveOutcome,
  type BotSession,
} from './game.ts'
import { pickLang, t, type Lang } from './i18n.ts'
import { parsePlacement } from './parse.ts'
import { renderCargoPanel, renderContainer } from './render.ts'
import type { Difficulty } from '../src/engine/opponentEngine.ts'
import type { FigureDef } from '../src/engine/rules.ts'

export interface RouteDeps {
  figures: FigureDef[]
  store: BotSessionStore
}

const sessions = new Map<number, BotSession>()

/** Постоянная reply-клавиатура: подписанные кнопки, которых нет у меню-кнопки. */
const KEYBOARD = {
  keyboard: [
    ['🎮 Партия', '📦 Груз'],
    ['ℹ️ Правила', '⌨️ Нотация'],
  ],
  is_persistent: true,
  resize_keyboard: true,
} as const

/** Отправка переведённого сообщения. */
function send(token: string, chatId: number, lang: Lang, key: string, params: Record<string, string | number> = {}): Promise<void> {
  return sendMessage(token, chatId, t(lang, key, params)).then(() => undefined)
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
  const sent = await sendMessage(token, session.chatId, text)
  if (sent.ok && sent.data) session.cargoPanelMessageId = sent.data.message_id
}

/** Строка счёта + текущая фаза. */
function scoreLine(lang: Lang, session: BotSession): string {
  return t(lang, 'statusLine', {
    ys: session.you.score,
    os: session.opp.score,
    phase: t(lang, session.phase === 'you_order' ? 'phaseYouOrder' : session.phase === 'you_fairplay' ? 'phaseYouFairPlay' : 'phaseYouPlace', {
      fig: session.pendingForYou?.label ?? '',
    }),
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
async function startGame(token: string, chatId: number, lang: Lang, args: string, figures: FigureDef[]): Promise<void> {
  const current = sessions.get(chatId)
  if (current && current.phase !== 'over') {
    await send(token, chatId, lang, 'playOver')
    return
  }
  const difficulty = parseDifficulty(args)
  const playerFirst = Math.random() < 0.5
  const session = createSession(chatId, lang, figures, difficulty, playerFirst)
  sessions.set(chatId, session)
  await publishCargoPanel(token, session)
  if (playerFirst) {
    await send(token, chatId, lang, 'coinYou')
    await send(token, chatId, lang, 'youOrder')
    markAwaiting(session)
    return
  }
  await send(token, chatId, lang, 'coinBot')
  await runBotTurn(token, session)
}

/** Бот выдаёт игроку фигуру и обновляет панель груза. */
async function requestFromPlayer(token: string, session: BotSession): Promise<void> {
  const next = botRequestsForYou(session)
  if (!next) {
    if (finishIfCargoExhausted(session)) await announceEnd(token, session)
    return
  }
  await publishCargoPanel(token, session)
  await send(token, session.chatId, session.lang, 'yourCargo', { fig: next.label, size: next.size })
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
      await send(token, session.chatId, session.lang, 'botFairPlayAsk', { fig: fig.label, pct: outcome.pct ?? 0 })
      markAwaiting(session)
      return
    }
    if (outcome.kind === 'fairplay_declined') {
      await send(token, session.chatId, session.lang, 'botFairPlayRejected', { pct: outcome.pct ?? 0 })
      await send(token, session.chatId, session.lang, 'youOrder')
      markAwaiting(session)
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

/** Финал: результат, счёт, остаток груза; сессия удаляется. */
async function announceEnd(token: string, session: BotSession): Promise<void> {
  await send(token, session.chatId, session.lang, 'gameEnd', {
    result: t(session.lang, resultKey(session.winner)),
    ys: session.you.score,
    os: session.opp.score,
    yRem: session.you.available.size,
    oRem: session.opp.available.size,
  })
  sessions.delete(session.chatId)
}

/** Фаза you_order: игрок заказывает фигуру боту. */
async function handlePlayerOrder(token: string, session: BotSession, raw: string): Promise<void> {
  const m = raw.match(/\d{1,2}/)
  if (!m) {
    await send(token, session.chatId, session.lang, 'orderBad')
    return
  }
  const figureId = parseInt(m[0], 10)
  const order = checkPlayerOrder(session, figureId)
  if (!order.ok) {
    await send(token, session.chatId, session.lang, 'orderUsed', { fig: figureId })
    return
  }
  acceptPlayerOrder(session, order.figure)
  await runBotTurn(token, session)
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
  await send(token, session.chatId, session.lang, 'youOrder')
  markAwaiting(session)
}

/** Пас игрока («пас» / «pass» / «сдаюсь»). */
function isPass(raw: string): boolean {
  return /^(пас|pass|сдаюсь|здаюся)\b/i.test(raw.trim())
}

/** Вердикт по навесу бота: только «да» / «нет» на трёх языках бота. */
function parseFairPlayReply(raw: string): boolean | null {
  const s = raw.trim().toLowerCase()
  if (/^(да|так|yes|ок|ok|соглас|згод)/.test(s)) return true
  if (/^(нет|no|не|отклон|адхіл)/.test(s)) return false
  return null
}

/** Один апдейт → одна маршрутизация.Сессия уже загружена в sessions адаптером. */
async function routeUpdateCore(token: string, upd: TgUpdate, figures: FigureDef[]): Promise<void> {
  const msg = upd.message
  if (!msg?.text || !msg.chat) return
  const chatId = msg.chat.id
  const lang = pickLang(msg.from?.language_code)
  const raw = msg.text.trim()
  const session = sessions.get(chatId)

  if (raw.startsWith('/start')) {
    await sendMessage(token, chatId, t(lang, 'welcome', { name: msg.from?.first_name ?? 'loader' }), KEYBOARD)
    return
  }
  if (raw.startsWith('/help')) return send(token, chatId, lang, 'help')
  if (raw.startsWith('/rules') || raw === 'ℹ️ Правила') return send(token, chatId, lang, 'rules')
  if (raw.startsWith('/notation') || raw === '⌨️ Нотация') return send(token, chatId, lang, 'notation')
  if (raw.startsWith('/play') || raw === '🎮 Партия') {
    await startGame(token, chatId, lang, raw.replace(/^\/play\s*/i, ''), figures)
    return
  }
  if (raw.startsWith('/stop')) {
    sessions.delete(chatId)
    return send(token, chatId, lang, 'stopped')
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
      phase: t(lang, session.phase === 'you_order' ? 'phaseYouOrder' : session.phase === 'you_fairplay' ? 'phaseYouFairPlay' : 'phaseYouPlace', {
        fig: session.pendingForYou?.label ?? '',
      }),
    })
  }

  if (!session) return send(token, chatId, lang, 'noSession')
  if (session.phase === 'over') return send(token, chatId, lang, 'playOver')

  if (session.phase === 'you_fairplay') {
    const verdict = parseFairPlayReply(raw)
    if (verdict === null) return send(token, chatId, lang, 'fairPlayAnswerBad')
    const fig = session.pendingForBot
    const outcome = respondToBotFairPlay(session, verdict)
    if (outcome.kind === 'fairplay_declined') {
      await send(token, chatId, lang, 'botFairPlayRejected', { pct: outcome.pct ?? 0 })
      await send(token, chatId, lang, 'youOrder')
      markAwaiting(session)
      return
    }
    if (outcome.kind !== 'placed' && outcome.kind !== 'sealed') return
    if (fig) await afterBotPlacement(token, session, fig, outcome)
    return
  }

  if (session.phase === 'you_order') {
    if (isPass(raw)) return send(token, chatId, lang, 'unknown')
    return handlePlayerOrder(token, session, raw)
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
 * Публичная точка входа. Один и тот же код работает в локальном polling и в
 * вебхуке: перед апдейтом сессия поднимается из store, после — сохраняется
 * (или удаляется, если партия закончилась / игрок нажал /stop).
 */
export async function routeUpdate(token: string, upd: TgUpdate, deps: RouteDeps): Promise<void> {
  const chatId = upd.message?.chat?.id
  if (chatId != null) {
    const stored = await deps.store.load(chatId)
    if (stored) sessions.set(chatId, stored)
  }
  try {
    await routeUpdateCore(token, upd, deps.figures)
  } finally {
    if (chatId != null) {
      const after = sessions.get(chatId)
      if (after) await deps.store.save(after)
      else await deps.store.remove(chatId)
    }
  }
}
