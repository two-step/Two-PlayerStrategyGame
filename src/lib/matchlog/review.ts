// Review ("Разборы") helpers: load a saved game (single record or self+opponent
// bundle), build one chronological move timeline across both containers, replay
// any prefix for read-only review, and truncate records for a fork.
import { createMatch, migrate, parse, verify } from './core.ts'
import * as rules from '../../engine/rules.ts'
import type { Cell, MatchMove, MatchRecord } from './types.ts'

export type ReviewGameFile =
  | { kind: 'record'; record: MatchRecord }
  | { kind: 'bundle'; self: MatchRecord; opponent: MatchRecord }

export interface ReviewMove {
  /** 1-based position in the combined timeline. */
  index: number
  side: 'self' | 'opponent'
  fig: number
  notation: string
  dots: Cell[]
  cells: Cell[]
  snapshotAfter: string[]
  recordSeq: number
  timing: MatchMove['timing']
  result: MatchMove['result']
}

export interface ReviewPiece {
  id: number
  cells: Cell[]
  dotIdx: number[]
}

export interface ReviewFrameState {
  filledYou: Set<string>
  filledOpp: Set<string>
  piecesYou: ReviewPiece[]
  piecesOpp: ReviewPiece[]
  usedForYou: Set<number>
  usedForOpp: Set<number>
  lastRequestToYou: number | null
  lastRequestToOpp: number | null
  requester: 'you' | 'opp' | null
}

/** Piece projection for ContainerGrid: dotIdx indexes into the stored sorted cells. */
export function pieceFromMove(move: Pick<MatchMove, 'fig' | 'cells' | 'dots'>): ReviewPiece {
  const cells = move.cells.map(([r, c]) => [r, c] as Cell)
  const dotIdx = move.dots
    .map(([r, c]) => cells.findIndex(([cr, cc]) => cr === r && cc === c))
    .filter((index) => index >= 0)
  return { id: move.fig, cells, dotIdx }
}

/** Parse a `puzzlestow-match` record or a `puzzlestow-match-bundle` session. */
export function parseReviewGameText(text: string): ReviewGameFile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('not a PuzzleStow game file')
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not a PuzzleStow game file')
  const value = raw as Record<string, unknown>
  if (value.format === 'puzzlestow-match') {
    return { kind: 'record', record: parse(text) }
  }
  if (value.format === 'puzzlestow-match-bundle') {
    if (value.version !== 1) throw new Error('unsupported bundle version')
    if (value.boardRows !== undefined && value.boardRows !== 11) throw new Error('unsupported board size')
    if (!value.self || !value.opponent) throw new Error('bundle is missing a record')
    const self = parse(JSON.stringify(value.self))
    const opponent = parse(JSON.stringify(value.opponent))
    if (self.scope !== 'full' || opponent.scope !== 'full') throw new Error('bundle records must be full')
    return { kind: 'bundle', self, opponent }
  }
  throw new Error('not a PuzzleStow game file')
}

/** A scoped `self`/`opponent` slice can still be replayed on its own container. */
function asFullRecord(record: MatchRecord): MatchRecord {
  if (record.scope === 'full') return record
  if (record.scope !== 'self' && record.scope !== 'opponent') {
    throw new Error('a segment record cannot be replayed from the start')
  }
  const rest = { ...record } as Record<string, unknown>
  delete rest.scopeFilter
  delete rest.source
  const full = { ...rest, scope: 'full', moves: record.moves } as unknown as MatchRecord
  // Re-finalize hashes for the new scope first, then let verify() replay every move
  // against the engine so a scoped slice can only be promoted when it truly replays.
  const migrated = migrate(full)
  const checked = verify(migrated)
  if (!checked.ok) throw new Error(`scoped record cannot be replayed: ${checked.errors.join('; ')}`)
  return migrated
}

/** Sandbox review keeps only the player's own moves (a bundle's self record). */
export function prepareSandboxRecord(game: ReviewGameFile): MatchRecord {
  const record = game.kind === 'bundle' ? game.self : game.record
  if (record.scope !== 'full' && record.scope !== 'self') {
    throw new Error('Sandbox review needs your own moves')
  }
  if (!record.moves.every((move) => move.side === 'self')) {
    throw new Error('Sandbox review shows your own moves only')
  }
  return asFullRecord(record)
}

/** Practice review needs both containers; a self-only record is paired with an empty opponent. */
export function preparePracticeRecords(game: ReviewGameFile): { self: MatchRecord; opponent: MatchRecord } {
  if (game.kind === 'bundle') {
    return { self: asFullRecord(game.self), opponent: asFullRecord(game.opponent) }
  }
  const record = game.record
  if (record.scope !== 'full' && record.scope !== 'self') {
    throw new Error('Practice review needs your own record or a session bundle')
  }
  if (!record.moves.every((move) => move.side === 'self')) {
    throw new Error('Practice review needs your own record or a session bundle')
  }
  const self = asFullRecord(record)
  const opponent = createMatch({ mode: 'practice', id: self.id, createdAt: self.createdAt })
  return { self, opponent }
}

function moveTime(move: MatchMove): number {
  const answered = Date.parse(move.timing.answeredAt)
  if (Number.isFinite(answered)) return answered
  const requested = Date.parse(move.timing.requestedAt)
  return Number.isFinite(requested) ? requested : 0
}

/** Interleave the two per-container records into the order the moves were played. */
export function buildReviewTimeline(self: MatchRecord, opponent: MatchRecord): ReviewMove[] {
  const entries: { side: 'self' | 'opponent'; move: MatchMove }[] = [
    ...self.moves.map((move) => ({ side: 'self' as const, move })),
    ...opponent.moves.map((move) => ({ side: 'opponent' as const, move })),
  ]
  entries.sort((a, b) => {
    const byAnswered = moveTime(a.move) - moveTime(b.move)
    if (byAnswered !== 0) return byAnswered
    const reqA = Date.parse(a.move.timing.requestedAt) || 0
    const reqB = Date.parse(b.move.timing.requestedAt) || 0
    if (reqA !== reqB) return reqA - reqB
    if (a.move.seq !== b.move.seq) return a.move.seq - b.move.seq
    return a.side === 'self' ? -1 : 1
  })
  return entries.map(({ side, move }, index) => ({
    index: index + 1,
    side,
    fig: move.fig,
    notation: move.notation,
    dots: move.dots.map(([r, c]) => [r, c] as Cell),
    cells: move.cells.map(([r, c]) => [r, c] as Cell),
    snapshotAfter: [...move.snapshotAfter],
    recordSeq: move.seq,
    timing: move.timing,
    result: move.result,
  }))
}

/** Reconstruct the game state after the first `count` moves of the timeline. */
export function reviewFrameState(timeline: ReviewMove[], count: number): ReviewFrameState {
  const k = Math.max(0, Math.min(count, timeline.length))
  const upto = timeline.slice(0, k)
  const selfMoves = upto.filter((move) => move.side === 'self')
  const oppMoves = upto.filter((move) => move.side === 'opponent')
  const lastSelf = selfMoves[selfMoves.length - 1]
  const lastOpp = oppMoves[oppMoves.length - 1]
  let requester: 'you' | 'opp' | null
  if (k === 0) {
    if (timeline.length === 0) requester = null
    else requester = timeline[0].side === 'self' ? 'opp' : 'you'
  } else {
    requester = upto[upto.length - 1].side === 'self' ? 'you' : 'opp'
  }
  return {
    filledYou: new Set(lastSelf?.snapshotAfter ?? []),
    filledOpp: new Set(lastOpp?.snapshotAfter ?? []),
    piecesYou: selfMoves.map((move) => pieceFromMove(move)),
    piecesOpp: oppMoves.map((move) => pieceFromMove(move)),
    usedForYou: new Set(selfMoves.map((move) => move.fig)),
    usedForOpp: new Set(oppMoves.map((move) => move.fig)),
    lastRequestToYou: lastSelf?.fig ?? null,
    lastRequestToOpp: lastOpp?.fig ?? null,
    requester,
  }
}

/** True when a game can be continued from the first `count` timeline moves. */
export function reviewCanContinue(timeline: ReviewMove[], count: number, rows: number): boolean {
  if (timeline.length === 0) return false
  const k = Math.max(0, Math.min(count, timeline.length))
  const state = reviewFrameState(timeline, k)
  const closed = (filled: Set<string>) => {
    const dead = rules.computeDeadCells(filled, rows)
    return rules.closedRows(filled, rows, dead).size + rules.closedCols(filled, rows, dead).size
  }
  if (closed(state.filledYou) >= 5 || closed(state.filledOpp) >= 5) return false
  const last = k > 0 ? timeline[k - 1] : null
  return !last?.result.sealsExit
}

/** Keep the first `count` moves of a full record and re-finalize its hashes. */
export function truncateRecord(record: MatchRecord, count: number): MatchRecord {
  const full = asFullRecord(record)
  const keep = Math.max(0, Math.min(count, full.moves.length))
  if (keep === full.moves.length) return full
  const moves = full.moves.slice(0, keep).map((move) => JSON.parse(JSON.stringify(move)) as MatchMove)
  return migrate({ ...full, moves, updatedAt: new Date().toISOString() })
}
