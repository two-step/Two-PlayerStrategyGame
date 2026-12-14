// ── Bot session persistence ────────────────────────────────────────────────
// The webhook Edge Function has no process memory between updates, so a whole
// BotSession is stored as one JSONB document in public.tg_bot_sessions.state.
// Local long polling uses MemorySessionStore and works exactly the same way.
// Sets/Maps become arrays; no rule logic lives here.

import type { BotSession, Side } from './game.ts'
import type { Cells, FigureDef } from '../src/engine/rules.ts'
import type { Difficulty } from '../src/engine/opponentEngine.ts'
import type { Lang } from './i18n.ts'
import type { MatchRecord } from '../src/lib/matchlog/types.ts'

const VERSION = 2
const PHASES = ['you_order', 'you_place', 'you_fairplay', 'over']
const DIFFICULTIES = ['easy', 'medium', 'hard']
const LANGS = ['ru', 'be', 'en']

export interface BotSessionStore {
  load(chatId: number): Promise<BotSession | null>
  save(session: BotSession): Promise<void>
  remove(chatId: number): Promise<void>
}

interface StoredSide {
  filled: string[]
  available: FigureDef[]
  score: number
  /** Необязательное: старые сессии без номеров в контейнере грузятся без pieces. */
  pieces?: { id: number; cells: Cells }[]
}

export interface StoredMatchLogs {
  self: MatchRecord | null
  opponent: MatchRecord | null
}

export interface StoredSession {
  version: number
  chatId: number
  lang: Lang
  rows: number
  difficulty: Difficulty
  you: StoredSide
  opp: StoredSide
  phase: BotSession['phase']
  pendingForBot: FigureDef | null
  pendingForYou: FigureDef | null
  pendingBotFairPlay: { cells: Cells; ratio: number } | null
  cargoPanelMessageId: number | null
  /** Необязательное поле: старые сессии v2 без виджета грузятся без него. */
  widgetMessageId?: number | null
  /** Необязательное поле: карточка хода живёт отдельно от HTML-виджета. */
  moveCardMessageId?: number | null
  moveCardPlain?: boolean
  /** Необязательные поля: три PNG-карточки живут отдельно от HTML-виджета. */
  containerPhotoId?: number | null
  cargoPhotoId?: number | null
  figuresPhotoId?: number | null
  fallbackRow: number | null
  fallbackQ: number
  /** Транзиентные сообщения прошлого апдейта и сетка заказа. */
  ephemeral?: number[]
  orderMessageId?: number | null
  /** Последняя строка хода; живёт в caption карточки, не в чате. */
  lastMoveNote?: string | null
  awaitingSince: string | null
  matches: StoredMatchLogs
  lastGivenToYou: number | null
  /** Необязательное поле: старые сессии v2 без канала грузятся без source. */
  startSource?: string | null
  winner: BotSession['winner']
}

function storeSide(side: Side): StoredSide {
  return {
    filled: [...side.filled],
    available: [...side.available.values()],
    score: side.score,
    pieces: side.pieces ?? [],
  }
}

/** Pure conversion; the document is safe to JSON.stringify into JSONB. */
export function serializeSession(session: BotSession): StoredSession {
  return {
    version: VERSION,
    chatId: session.chatId,
    lang: session.lang,
    rows: session.rows,
    difficulty: session.difficulty,
    you: storeSide(session.you),
    opp: storeSide(session.opp),
    phase: session.phase,
    pendingForBot: session.pendingForBot,
    pendingForYou: session.pendingForYou,
    pendingBotFairPlay: session.pendingBotFairPlay,
    cargoPanelMessageId: session.cargoPanelMessageId,
    widgetMessageId: session.widgetMessageId ?? null,
    moveCardMessageId: session.moveCardMessageId ?? null,
    moveCardPlain: session.moveCardPlain === true,
    containerPhotoId: session.containerPhotoId ?? null,
    cargoPhotoId: session.cargoPhotoId ?? null,
    figuresPhotoId: session.figuresPhotoId ?? null,
    fallbackRow: session.fallbackRow,
    fallbackQ: session.fallbackQ,
    ephemeral: session.ephemeral ?? [],
    orderMessageId: session.orderMessageId ?? null,
    lastMoveNote: session.lastMoveNote ?? null,
    awaitingSince: session.awaitingSince,
    matches: session.matches,
    lastGivenToYou: session.lastGivenToYou,
    startSource: session.startSource,
    winner: session.winner,
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function reviveSide(value: unknown): Side | null {
  if (!isObject(value) || !Array.isArray(value.filled) || !Array.isArray(value.available)) return null
  if (!value.filled.every((c) => typeof c === 'string')) return null
  const available = new Map<number, FigureDef>()
  for (const fig of value.available) {
    if (!isObject(fig) || typeof fig.id !== 'number') return null
    available.set(fig.id, fig as unknown as FigureDef)
  }
  const pieces: { id: number; cells: Cells }[] = []
  if (Array.isArray(value.pieces)) {
    for (const piece of value.pieces) {
      if (isObject(piece) && typeof piece.id === 'number' && Array.isArray(piece.cells)) {
        pieces.push({ id: piece.id, cells: piece.cells as Cells })
      }
    }
  }
  return {
    filled: new Set<string>(value.filled as string[]),
    available,
    score: typeof value.score === 'number' ? value.score : 0,
    pieces,
  }
}

function reviveMatch(value: unknown): MatchRecord | null {
  if (!isObject(value) || value.format !== 'puzzlestow-match' || !Array.isArray(value.moves)) return null
  return value as unknown as MatchRecord
}

/** Corrupt or outdated documents are dropped instead of crashing the bot. */
export function deserializeSession(raw: unknown): BotSession | null {
  if (!isObject(raw) || raw.version !== VERSION) return null
  if (typeof raw.chatId !== 'number') return null
  if (typeof raw.lang !== 'string' || !LANGS.includes(raw.lang)) return null
  if (typeof raw.difficulty !== 'string' || !DIFFICULTIES.includes(raw.difficulty)) return null
  if (typeof raw.phase !== 'string' || !PHASES.includes(raw.phase)) return null
  if (typeof raw.rows !== 'number') return null
  const you = reviveSide(raw.you)
  const opp = reviveSide(raw.opp)
  if (!you || !opp) return null

  const winner = raw.winner === 'you' || raw.winner === 'opp' || raw.winner === 'draw' ? raw.winner : null
  const cargoPanelMessageId = typeof raw.cargoPanelMessageId === 'number' ? raw.cargoPanelMessageId : null
  const widgetMessageId = typeof raw.widgetMessageId === 'number' ? raw.widgetMessageId : null
  const moveCardMessageId = typeof raw.moveCardMessageId === 'number' ? raw.moveCardMessageId : null
  const moveCardPlain = raw.moveCardPlain === true
  const containerPhotoId = typeof raw.containerPhotoId === 'number' ? raw.containerPhotoId : null
  const cargoPhotoId = typeof raw.cargoPhotoId === 'number' ? raw.cargoPhotoId : null
  const figuresPhotoId = typeof raw.figuresPhotoId === 'number' ? raw.figuresPhotoId : null
  const fallbackRow = typeof raw.fallbackRow === 'number' && raw.fallbackRow >= 0 && raw.fallbackRow <= 10 ? raw.fallbackRow : null
  const fallbackQ = typeof raw.fallbackQ === 'number' && raw.fallbackQ >= 0 && raw.fallbackQ <= 3 ? raw.fallbackQ : 0
  const ephemeral = Array.isArray(raw.ephemeral)
    ? (raw.ephemeral.filter((id) => typeof id === 'number') as number[])
    : []
  const orderMessageId = typeof raw.orderMessageId === 'number' ? raw.orderMessageId : null
  const lastMoveNote = typeof raw.lastMoveNote === 'string' && raw.lastMoveNote.length <= 400 ? raw.lastMoveNote : null
  const awaitingSince = typeof raw.awaitingSince === 'string' ? raw.awaitingSince : null
  const lastGivenToYou = typeof raw.lastGivenToYou === 'number' ? raw.lastGivenToYou : null
  const startSource = typeof raw.startSource === 'string' && raw.startSource.length <= 64 ? raw.startSource : null
  const pendingForBot = (raw.pendingForBot as FigureDef | null) ?? null
  const pendingForYou = (raw.pendingForYou as FigureDef | null) ?? null
  let pendingBotFairPlay: BotSession['pendingBotFairPlay'] = null
  if (isObject(raw.pendingBotFairPlay) && Array.isArray(raw.pendingBotFairPlay.cells) && typeof raw.pendingBotFairPlay.ratio === 'number') {
    pendingBotFairPlay = {
      cells: raw.pendingBotFairPlay.cells as Cells,
      ratio: raw.pendingBotFairPlay.ratio,
    }
  }
  const rawMatches = isObject(raw.matches) ? raw.matches : {}
  const matches: StoredMatchLogs = {
    self: reviveMatch(rawMatches.self),
    opponent: reviveMatch(rawMatches.opponent),
  }

  return {
    chatId: raw.chatId,
    lang: raw.lang as Lang,
    rows: raw.rows,
    difficulty: raw.difficulty as Difficulty,
    you,
    opp,
    phase: raw.phase as BotSession['phase'],
    pendingForBot,
    pendingForYou,
    pendingBotFairPlay,
    cargoPanelMessageId,
    widgetMessageId,
    moveCardMessageId,
    moveCardPlain,
    containerPhotoId,
    cargoPhotoId,
    figuresPhotoId,
    fallbackRow,
    fallbackQ,
    ephemeral,
    orderMessageId,
    lastMoveNote,
    awaitingSince,
    matches,
    lastGivenToYou,
    startSource,
    winner,
  }
}

/** Local dev / tests: same contract as the Supabase-backed store. */
export class MemorySessionStore implements BotSessionStore {
  private readonly rows = new Map<number, StoredSession>()

  async load(chatId: number): Promise<BotSession | null> {
    const raw = this.rows.get(chatId)
    return raw ? deserializeSession(raw) : null
  }

  async save(session: BotSession): Promise<void> {
    this.rows.set(session.chatId, serializeSession(session))
  }

  async remove(chatId: number): Promise<void> {
    this.rows.delete(chatId)
  }
}
