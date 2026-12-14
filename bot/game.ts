// ── Игровая сессия бота: состояние партии и ходы ─────────────────────────────
// Назначение: «Practice через Telegram» по концепту (ред. 2, §1.1) —
// детерминированный не-ИИ соперник (createOpponentEngine), та же логика правил
// (checkPlacement), что и на сайте. Честная маркировка: партия unrated, в
// квалификацию ничего не идёт. Инварианты: у каждой стороны ровно 27 фигур
// (fixtures), id используется ровно один раз; конец партии — 5 закрытых рядов
// (канон движка), исчерпание груза, пас или 44d (запечатанный выход).

import {
  checkPlacement,
  closedCols,
  closedRows,
  computeDeadCells,
  enumeratePlacements,
  formatNotation,
  type Cells,
  type FigureDef,
} from '../src/engine/rules.ts'
import { createOpponentEngine, type Difficulty, type OpponentEngine } from '../src/engine/opponentEngine.ts'
import type { Lang } from './i18n.ts'
import { appendMove, createMatch } from '../src/lib/matchlog/core.ts'
import { figureSetHash } from '../src/lib/matchlog/figures.ts'
import type { MatchRecord, Side as LogSide } from '../src/lib/matchlog/types.ts'
import { FIGURE_FIXTURE } from './figures.fixture.ts'
import { figuresFromFixture } from './figureGeometry.ts'

const ALL_FIGURES = figuresFromFixture(FIGURE_FIXTURE)

export const BOT_ROWS = 11 // UnderLodar: rated-контейнер 15×11 (канон пункта 31)
const WIN_CLOSED_ROWS = 5 // «first to close 5 rows» — канон opponentEngine

export interface Side {
  filled: Set<string>
  available: Map<number, FigureDef>
  score: number
  /** Размещённые фигуры: нужны для номеров в контейнере, как web `pieces`. */
  pieces: { id: number; cells: Cells }[]
}

export type Phase = 'you_order' | 'you_place' | 'you_fairplay' | 'over'

export interface BotSession {
  chatId: number
  lang: Lang
  rows: number
  difficulty: Difficulty
  you: Side
  opp: Side
  phase: Phase
  /** Фигура, заказанная игроком боту: бот обязан разместить её у себя. */
  pendingForBot: FigureDef | null
  /** Фигура, выданная ботом игроку: игрок обязан разместить её у себя. */
  pendingForYou: FigureDef | null
  /** Навес бота, ожидающий вердикта игрока (двусторонний fair play). */
  pendingBotFairPlay: { cells: Cells; ratio: number } | null
  /** id единственного редактируемого сообщения с панелью груза. */
  cargoPanelMessageId: number | null
  /** id сообщения с виджетом; null, если виджеты выключены или ещё не отправлены. */
  widgetMessageId?: number | null
  /** id карточки хода (rich/text); null, если карточка ещё не отправлена. */
  moveCardMessageId?: number | null
  /** Rich-карточка не поддерживается клиентом/API — правим как обычный текст. */
  moveCardPlain?: boolean
  /** Три сообщения с PNG: контейнеры, входящий груз, панель figure. */
  containerPhotoId?: number | null
  cargoPhotoId?: number | null
  figuresPhotoId?: number | null
  /** Inline-фолбэк: выбранный ряд A–K (0=K, rows-1=A) и поворот фигуры. */
  fallbackRow: number | null
  fallbackQ: number
  /** Транзиентные сообщения прошлого апдейта (подтверждения, монетка) — их удаляем. */
  ephemeral?: number[]
  /** Сообщение с сеткой заказа: живёт до выбора фигуры или нового заказа. */
  orderMessageId?: number | null
  /** Последний ход бота: живёт в caption под контейнерами, не отдельным сообщением. */
  lastMoveNote?: string | null
  /** Момент отправки последнего запроса игроку — внутренний учёт времени хода. */
  awaitingSince: string | null
  /** Две полные записи format=puzzlestow-match — по одной на контейнер (v1 §8). */
  matches: { self: MatchRecord | null; opponent: MatchRecord | null }
  /** Последняя выданная игроку фигура («не сразу обратно» у движка). */
  lastGivenToYou: number | null
  /** Откуда пришёл игрок: deep link из канала (`daily_1` и т.п.) или null. */
  startSource: string | null
  winner: 'you' | 'opp' | 'draw' | null
}


/** Точки нотации = опорные точки фигуры в ТЕКУЩЕЙ ориентации (индексы сохраняются). */
function dotPoints(fig: FigureDef, cells: Cells): { r: number; c: number }[] {
  return fig.dots.map((i) => cells[i]).map(([r, c]) => ({ r, c }))
}
function freshSide(figures: FigureDef[]): Side {
  return {
    filled: new Set<string>(),
    available: new Map(figures.map((f) => [f.id, f])),
    score: 0,
    pieces: [],
  }
}

/**
 * Новая партия. Постусловия: phase = you_order при playerFirst, иначе
 * you_place (бот первым: сразу закажет груз через botRequestsForYou).
 */
export function createSession(
  chatId: number,
  lang: Lang,
  figures: FigureDef[],
  difficulty: Difficulty,
  playerFirst: boolean,
  startSource: string | null = null,
): BotSession {
  // Only the canonical 27-figure set can produce a verifiable matchlog.
  // Synthetic/dev sessions simply have no canonical record, not a broken one.
  const recordable = figureSetHash(figures) === figureSetHash()
  const shared = recordable ? createMatch({ mode: 'practice' }) : null
  return {
    chatId,
    lang,
    rows: BOT_ROWS,
    difficulty,
    you: freshSide(figures),
    opp: freshSide(figures),
    phase: playerFirst ? 'you_order' : 'you_place',
    pendingForBot: null,
    pendingForYou: null,
    pendingBotFairPlay: null,
    cargoPanelMessageId: null,
    widgetMessageId: null,
    moveCardMessageId: null,
    moveCardPlain: false,
    containerPhotoId: null,
    cargoPhotoId: null,
    figuresPhotoId: null,
    fallbackRow: null,
    fallbackQ: 0,
    ephemeral: [],
    orderMessageId: null,
    lastMoveNote: null,
    awaitingSince: null,
    matches: shared
      ? {
          self: createMatch({ mode: 'practice', id: shared.id, createdAt: shared.createdAt }),
          opponent: createMatch({ mode: 'practice', id: shared.id, createdAt: shared.createdAt }),
        }
      : { self: null, opponent: null },
    lastGivenToYou: null,
    startSource,
    winner: null,
  }
}

/** Очки стороны: закрытые ряды + закрытые столбцы. Чистая функция. */
export function scoreOf(filled: Set<string>, rows: number): number {
  return closedRows(filled, rows).size + closedCols(filled, rows).size
}

function refreshScore(side: Side, rows: number): void {
  side.score = scoreOf(side.filled, rows)
}

// ── Ход игрока: заказ фигуры для бота ────────────────────────────────────────

export type OrderCheck = { ok: true; figure: FigureDef } | { ok: false; kind: 'bad' | 'used' }

/**
 * Проверка заказа игрока. Предусловия: figureId из чата. Постусловия:
 * ok — фигура ещё у бота (НЕ списывается: спишет enginePlaces); kind bad —
 * вне 1…27, used — уже отгружена. Повторный заказ использованной невозможен.
 */
export function checkPlayerOrder(session: BotSession, figureId: number): OrderCheck {
  const fig = session.opp.available.get(figureId)
  if (!fig) return { ok: false, kind: figureId >= 1 && figureId <= 27 ? 'used' : 'bad' }
  return { ok: true, figure: fig }
}

/** Приём заказа: списание с бота + постановка в очередь на размещение. */
export function acceptPlayerOrder(session: BotSession, fig: FigureDef): void {
  session.opp.available.delete(fig.id)
  session.pendingForBot = fig
  session.phase = 'you_place'
}

/**
 * Возврат заказанного груза боту, если размещение не состоялось не по вине
 * заказа (не запрошен fair play / движок выдал нелегальную клетку). Игрок
 * заказывает другую фигуру; списанной эта оставаться не должна.
 */
function releaseBotOrder(session: BotSession, fig: FigureDef): void {
  session.opp.available.set(fig.id, fig)
  session.pendingForBot = null
  session.phase = 'you_order'
}

export type BotMoveOutcome =
  | { kind: 'placed'; notation: string; pct?: number; overridden?: boolean }
  | { kind: 'sealed'; notation: string; pct?: number; overridden?: boolean }
  | { kind: 'pass'; notation: string }
  | { kind: 'fairplay_declined'; notation: string; reason?: string; pct?: number }
  | { kind: 'fairplay_ask'; notation: string; pct: number }

/**
 * Движок размещает заказанную игроком фигуру у себя.
 * Предусловия: session.pendingForBot != null. Постусловия: фигура списана при
 * placed/sealed/pass; при fairplay_ask её навес ждёт вердикта игрока (как на
 * сайте — соперник судит только процент); при fairplay_declined и нелегальном
 * ответе движка возвращена в груз бота — игрок заказывает другую.
 * Необязательный engine — тестовый шов; по умолчанию канонический движок(level).
 */
export function enginePlaces(session: BotSession, engine: OpponentEngine = createOpponentEngine({ difficulty: session.difficulty })): BotMoveOutcome {
  const fig = session.pendingForBot
  if (!fig) {
    botPasses(session)
    return { kind: 'pass', notation: '' }
  }
  const context = {
    rows: session.rows,
    ownAvailable: [...session.opp.available.values()].filter((f) => f.id !== fig.id),
  }
  const decision = engine.decidePlacement(fig, session.opp.filled, session.rows, context)
  if (decision.kind === 'pass') {
    session.opp.available.delete(fig.id)
    botPasses(session)
    return { kind: 'pass', notation: '' }
  }
  if (decision.kind !== 'place') {
    releaseBotOrder(session, fig)
    return { kind: 'fairplay_declined', notation: '', reason: decision.message }
  }
  const check = checkPlacement(decision.cells, session.opp.filled, session.rows)
  if (check.needsFairPlay) {
    // The bot never judges its own overhang: the player is the opponent here.
    const pct = Math.round((check.overhangRatio ?? 0) * 100)
    session.pendingBotFairPlay = { cells: decision.cells, ratio: check.overhangRatio ?? 0 }
    session.phase = 'you_fairplay'
    return { kind: 'fairplay_ask', notation: '', pct }
  }
  if (!check.ok) {
    releaseBotOrder(session, fig)
    return { kind: 'fairplay_declined', notation: '', reason: check.reason }
  }
  return applyBotPlacement(session, fig, decision.cells, false, Boolean(check.sealsExit), Math.round((check.overhangRatio ?? 0) * 1000))
}

/**
 * Вердикт игрока по навесу бота. Как на сайте: соперник оценивает только
 * процент; при отказе вето действует, только если у фигуры есть чистое место.
 * Если чистого места нет, исключение фиксируется сообщением и груз встаёт —
 * иначе вето делало бы легальную фигуру неставимой.
 */
export function respondToBotFairPlay(session: BotSession, approve: boolean): BotMoveOutcome {
  const pending = session.pendingBotFairPlay
  const fig = session.pendingForBot
  if (!pending || !fig) return { kind: 'fairplay_declined', notation: '' }
  session.pendingBotFairPlay = null
  session.phase = 'you_place' // the bot move is settled; next it hands cargo to the player
  const pct = Math.round(pending.ratio * 100)

  if (!approve) {
    const cleanAlternative = enumeratePlacements(fig, session.opp.filled, session.rows).length > 0
    if (cleanAlternative) {
      releaseBotOrder(session, fig)
      return { kind: 'fairplay_declined', notation: '', pct }
    }
  }
  // Approval clears only the overhang verdict; every other rule still applies.
  const check = checkPlacement(pending.cells, session.opp.filled, session.rows, true)
  if (!check.ok) {
    releaseBotOrder(session, fig)
    return { kind: 'fairplay_declined', notation: '', pct, reason: check.reason }
  }
  const outcome = applyBotPlacement(session, fig, pending.cells, true, Boolean(check.sealsExit), Math.round(pending.ratio * 1000))
  if (outcome.kind !== 'placed' && outcome.kind !== 'sealed') return outcome
  return { ...outcome, pct, overridden: !approve }
}

/** Отметить момент, когда игрок получил запрос и начал ждать его ответа. */
export function markAwaiting(session: BotSession): void {
  session.awaitingSince = new Date().toISOString()
}

/**
 * Снять отметку ожидания в момент принятого хода. Для свободной сессии matchlog
 * v1 §6 разрешает `responseMs = answeredAt - requestedAt` без пары ответных
 * меток; `qualification` остаётся false. Некорректные/отклонённые попытки
 * отметку не снимают — время идёт до принятого хода.
 */
function consumeResponseTiming(session: BotSession): { requestedAt: string; answeredAt: string; responseMs: number } {
  const answeredAt = new Date().toISOString()
  const requestedAt = session.awaitingSince ?? answeredAt
  const elapsed = Date.parse(answeredAt) - Date.parse(requestedAt)
  session.awaitingSince = null
  return {
    requestedAt,
    answeredAt,
    responseMs: Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0,
  }
}

/**
 * Append a canonical matchlog move to that side's container record.
 * Matchlog v1 §8: a two-container game is TWO full records; `side` names the
 * executor inside its own record. Timing is internal-only: qualification=false.
 */
function recordMatchMove(
  session: BotSession,
  side: LogSide,
  fig: FigureDef,
  cells: Cells,
  notation: string,
  fairPlay: boolean,
  overhangPermille: number,
  sealsExit: boolean,
): void {
  const record = side === 'self' ? session.matches.self : session.matches.opponent
  if (!record) return
  const board = side === 'self' ? session.you.filled : session.opp.filled
  const deadBefore = computeDeadCells(board, session.rows)
  const after = new Set(board)
  for (const [r, c] of cells) after.add(`${r},${c}`)
  const newDead = computeDeadCells(after, session.rows).size - deadBefore.size
  const timing = consumeResponseTiming(session)
  const updated = appendMove(record, {
    side,
    fig: fig.id,
    notation,
    dots: dotPoints(fig, cells).map((p) => [p.r, p.c] as [number, number]),
    cells,
    result: {
      ok: true,
      reason: null,
      overhangPermille,
      fairPlay,
      newDead,
      sealsExit,
    },
    timing: { ...timing, qualification: false },
  }, { figures: ALL_FIGURES })
  if (side === 'self') session.matches.self = updated
  else session.matches.opponent = updated
}

/**
 * Списание фигуры + счёт + конец партии (5 рядов / 44d).
 * Предусловия: check уже пропустил клетки. Постусловия: фигура списана,
 * pendingForBot очищена; sealsExit → победа игрока (44d).
 */
export function applyBotPlacement(
  session: BotSession,
  fig: FigureDef,
  cells: Cells,
  fairPlay: boolean,
  sealsExit: boolean,
  overhangPermille = 0,
): BotMoveOutcome {
  const notation = formatNotation(fig.id, dotPoints(fig, cells), session.rows)
  recordMatchMove(session, 'opponent', fig, cells, notation, fairPlay, overhangPermille, sealsExit)
  for (const [r, c] of cells) session.opp.filled.add(`${r},${c}`)
  session.opp.pieces.push({ id: fig.id, cells })
  session.opp.available.delete(fig.id)
  session.pendingForBot = null
  refreshScore(session.opp, session.rows)
  // 44d: the placing side loses when its own load seals the return path. As on the
  // site, that verdict comes BEFORE the 5-rows score — even if the same move closed
  // the fifth row, the sealed exit is the loss.
  if (sealsExit) {
    finishGame(session, 'you')
    return { kind: 'sealed', notation }
  }
  if (session.opp.score >= WIN_CLOSED_ROWS) finishGame(session, 'opp')
  return { kind: 'placed', notation }
}

// ── Ход бота: заказ фигуры игроку ────────────────────────────────────────────

/**
 * Движок выбирает фигуру для игрока (защита «не сразу обратно»).
 * Предусловия: у игрока есть доступные фигуры. Постусловия: pendingForYou
 * установлена, фигура списана с you.available сразу (выдана); phase you_place.
 * Возвращает null, если выбрать нечего — конец по счёту.
 */
export function botRequestsForYou(session: BotSession): FigureDef | null {
  const pool = [...session.you.available.values()]
  if (pool.length === 0) return null
  const engine = createOpponentEngine({ difficulty: session.difficulty })
  const decision = engine.chooseFigureToRequest(pool, session.lastGivenToYou, {
    rows: session.rows,
    humanFilled: session.you.filled,
    humanAvailable: pool,
  })
  if (decision.kind !== 'request') return null
  const fig = session.you.available.get(decision.figureId)
  if (!fig) return null
  session.you.available.delete(fig.id)
  session.pendingForYou = fig
  session.lastGivenToYou = fig.id
  session.phase = 'you_place'
  return fig
}

// ── Ход игрока: размещение выданной фигуры ───────────────────────────────────

export type PlayerMoveOutcome =
  | { kind: 'placed'; cells: Cells; notation: string; sealsExit: boolean; pct?: number; overridden?: boolean }
  | { kind: 'rejected'; reason: string }
  | { kind: 'fairplay_declined'; pct: number }
  | { kind: 'unparsed' }

/**
 * Игрок размещает pendingForYou по кандидатам парсера (по порядку).
 * Предусловия: pendingForYou != null; candidates от parsePlacement.
 * Постусловия: при placed — фигура в контейнере (списана при выдаче), счёт
 * обновлён, фаза → you_order; sealsExit (44d) — партия проиграна игроком.
 */
export function playerPlaces(session: BotSession, candidates: Cells[]): PlayerMoveOutcome {
  const fig = session.pendingForYou
  if (!fig || candidates.length === 0) return { kind: 'unparsed' }
  for (const cells of candidates) {
    const check = checkPlacement(cells, session.you.filled, session.rows)
    if (check.needsFairPlay) {
      const engine = createOpponentEngine({ difficulty: session.difficulty })
      const verdict = engine.respondToFairPlay(check.overhangRatio ?? 0)
      const pct = Math.round((check.overhangRatio ?? 0) * 100)
      // Site canon (2026-12-04): the opponent keeps its veto only while a
      // fair-play-clean alternative actually exists for this figure.
      const cleanAlternative = enumeratePlacements(fig, session.you.filled, session.rows).length > 0
      const engineApproved = verdict.kind === 'fair_play_response' && verdict.approve
      if (!engineApproved && cleanAlternative) {
        return { kind: 'fairplay_declined', pct }
      }
      const approved = checkPlacement(cells, session.you.filled, session.rows, true)
      if (approved.ok) {
        const placed = commitPlayerPlacement(
          session,
          fig,
          cells,
          Boolean(approved.sealsExit),
          true,
          Math.round((check.overhangRatio ?? 0) * 1000),
        )
        if (placed.kind === 'placed') return { ...placed, pct, overridden: !engineApproved }
        return placed
      }
      continue
    }
    if (check.ok) {
      return commitPlayerPlacement(session, fig, cells, Boolean(check.sealsExit), false, Math.round((check.overhangRatio ?? 0) * 1000))
    }
  }
  const first = checkPlacement(candidates[0] ?? null, session.you.filled, session.rows)
  return { kind: 'rejected', reason: first.reason ?? 'Placement is illegal' }
}

/** Финализация размещения игрока после успешной проверки. */
export function commitPlayerPlacement(
  session: BotSession,
  fig: FigureDef,
  cells: Cells,
  sealsExit: boolean,
  fairPlay = false,
  overhangPermille = 0,
): PlayerMoveOutcome {
  const notation = formatNotation(fig.id, dotPoints(fig, cells), session.rows)
  recordMatchMove(session, 'self', fig, cells, notation, fairPlay, overhangPermille, sealsExit)
  for (const [r, c] of cells) session.you.filled.add(`${r},${c}`)
  session.you.pieces.push({ id: fig.id, cells })
  session.pendingForYou = null
  refreshScore(session.you, session.rows)
  // Same order as the site: 44d is declared after the load lands and outranks
  // a 5-rows score closed by that same move.
  if (sealsExit) finishGame(session, 'opp')
  else if (session.you.score >= WIN_CLOSED_ROWS) finishGame(session, 'you')
  if (session.phase !== 'over') session.phase = 'you_order' // ход снова у заказчика
  return {
    kind: 'placed',
    cells,
    notation,
    sealsExit,
  }
}

/** Игрок признал: разместить не могу. Постусловия: партия окончена, победа бота, счёт <you.score>:5. */
export function playerPasses(session: BotSession): void {
  session.pendingForYou = null
  session.opp.score = WIN_CLOSED_ROWS
  finishGame(session, 'opp')
}

/** Бот признал: разместить не могу. Постусловия: партия окончена, победа игрока, счёт 5:<opp.score>. */
export function botPasses(session: BotSession): void {
  session.pendingForBot = null
  session.you.score = WIN_CLOSED_ROWS
  finishGame(session, 'you')
}

/** Завершение партии: фаза over + победитель (идемпотентно). */
function finishGame(session: BotSession, winner: 'you' | 'opp'): void {
  if (session.phase === 'over') return
  session.phase = 'over'
  session.winner = winner
}

/**
 * Естественный конец: груз исчерпан у обеих сторон → победа по счёту.
 * Возвращает true, если партия завершилась этим вызовом.
 */
export function finishIfCargoExhausted(session: BotSession): boolean {
  if (session.phase === 'over') return false
  if (session.you.available.size > 0 || session.opp.available.size > 0) return false
  session.winner =
    session.you.score > session.opp.score ? 'you' : session.you.score < session.opp.score ? 'opp' : 'draw'
  session.phase = 'over'
  return true
}

/** i18n-ключ результата по победителю. */
export function resultKey(winner: BotSession['winner']): string {
  if (winner === 'you') return 'resultYouWin'
  if (winner === 'opp') return 'resultYouLose'
  return 'resultDraw'
}
