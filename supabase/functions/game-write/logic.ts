// Pure validation helpers for the game-write Edge Function.
//
// Scope boundary: this module validates IDENTITY, PARTICIPATION and PAYLOAD SHAPE.
// Rule legality lives in rulesCheck.ts, which executes the project's existing
// src/engine/rules.ts on the server. Derived fields (overhang, closed rows) are
// recomputed there; the move log remains the source of truth and state_snapshot
// is derived from it.

export type Side = 'A' | 'B'
export type GameMode = 'rated' | 'practice' | 'tg_practice'
export type MoveStatus = 'valid' | 'pending_fair_play'

export interface GameRow {
  id: string
  status: string
  player_a_id: string | null
  player_b_id: string | null
  mode: string
  container_rows: number
}

export interface CreateGameValue {
  mode: GameMode
  container_rows: 10 | 11
  player_a_id: string
  player_b_id: string | null
}

export interface SubmitMoveValue {
  game_id: string
  sequence_no: number
  side: Side
  requested_by_side: Side
  figure_id: number
  orientation: 0 | 90 | 180 | 270
  notation: string
  overhang_ratio: number
  status: MoveStatus
  closed_rows: number[]
  duration_ms: number | null
}

export interface FinishGameValue {
  game_id: string
  winner_side: Side | 'draw'
  score_a: number
  score_b: number
  reason: string | null
}

export interface FairPlayValue {
  confirmation_id: string
  decision: 'approve' | 'decline'
  side: Side
}

export interface SnapshotMove {
  sequence_no: number
  side: Side
  requested_by_side: Side
  figure_id: number
  orientation: number
  notation: string
  overhang_ratio: number
  status: string
  closed_rows: number[]
}

export type Validation<T> = { ok: true; value: T } | { ok: false; error: string }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MODES: GameMode[] = ['rated', 'practice', 'tg_practice']
const ORIENTATIONS = [0, 90, 180, 270]
const MOVE_STATUSES: MoveStatus[] = ['valid', 'pending_fair_play']

function pass<T>(value: T): Validation<T> {
  return { ok: true, value }
}

function fail(error: string): Validation<never> {
  return { ok: false, error }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

function isInt(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function isSide(value: unknown): value is Side {
  return value === 'A' || value === 'B'
}

export function callerSide(game: GameRow, callerId: string): Side | null {
  if (game.player_a_id === callerId) return 'A'
  if (game.player_b_id === callerId) return 'B'
  return null
}

export function canWriteGame(game: GameRow, callerId: string, isAdmin: boolean): boolean {
  return isAdmin || callerSide(game, callerId) !== null
}

export function validateCreateGame(input: unknown, callerId: string, isAdmin: boolean): Validation<CreateGameValue> {
  if (!isRecord(input)) return fail('Body must be a JSON object')
  if (input.action !== 'create_game') return fail('Unexpected action')
  if (!MODES.includes(input.mode as GameMode)) return fail('Unsupported game mode')
  if (input.container_rows !== 10 && input.container_rows !== 11) return fail('container_rows must be 10 or 11')
  if (!isUuid(input.player_a_id)) return fail('player_a_id must be a UUID')
  if (!isAdmin && input.player_a_id !== callerId) return fail('A game can only be created for the caller')
  if (input.player_b_id !== undefined && input.player_b_id !== null && !isUuid(input.player_b_id)) {
    return fail('player_b_id must be a UUID or null')
  }
  const playerB = (input.player_b_id as string | null | undefined) ?? null
  if (playerB !== null && playerB === input.player_a_id) return fail('A player cannot play against themselves')
  if ('state_snapshot' in input) return fail('state_snapshot is derived by the function, do not send it')
  return pass({
    mode: input.mode as GameMode,
    container_rows: input.container_rows,
    player_a_id: input.player_a_id,
    player_b_id: playerB,
  })
}

export function validateSubmitMove(
  input: unknown,
  game: GameRow,
  callerId: string,
  isAdmin: boolean,
  maxSequence: number,
): Validation<SubmitMoveValue> {
  if (!isRecord(input)) return fail('Body must be a JSON object')
  if (input.action !== 'submit_move') return fail('Unexpected action')
  if (game.status !== 'active') return fail('Only an active game accepts moves')
  if (!canWriteGame(game, callerId, isAdmin)) return fail('Caller is not a participant of this game')
  if (!isUuid(input.game_id) || input.game_id !== game.id) return fail('game_id does not match the loaded game')
  if (!isInt(input.sequence_no, 1, maxSequence + 1) || input.sequence_no !== maxSequence + 1) {
    return fail('sequence_no must be exactly the next number in the log')
  }
  if (!isSide(input.side)) return fail('side must be A or B')
  const side = input.side
  if (!isAdmin && side !== callerSide(game, callerId)) return fail('side must match the caller')
  if (side === 'B' && game.player_b_id === null && !isAdmin) return fail('Only the server may write engine-side moves')
  if (!isSide(input.requested_by_side)) return fail('requested_by_side must be A or B')
  if (!isInt(input.figure_id, 1, 27)) return fail('figure_id must be between 1 and 27')
  if (!ORIENTATIONS.includes(input.orientation as number)) return fail('orientation must be 0, 90, 180 or 270')
  if (typeof input.notation !== 'string' || input.notation.trim().length === 0 || input.notation.length > 200) {
    return fail('notation must be a non-empty string up to 200 characters')
  }
  if (typeof input.overhang_ratio !== 'number' || !Number.isFinite(input.overhang_ratio) || input.overhang_ratio < 0 || input.overhang_ratio > 1) {
    return fail('overhang_ratio must be a number between 0 and 1')
  }
  const status = input.status === undefined ? 'valid' : input.status
  if (!MOVE_STATUSES.includes(status as MoveStatus)) return fail('Unsupported move status')
  if (input.closed_rows !== undefined) {
    if (!Array.isArray(input.closed_rows) || !input.closed_rows.every((r) => isInt(r, 0, 10))) {
      return fail('closed_rows must be an array of row indices 0..10')
    }
  }
  if (input.duration_ms !== undefined && input.duration_ms !== null && !isInt(input.duration_ms, 0, Number.MAX_SAFE_INTEGER)) {
    return fail('duration_ms must be a non-negative integer or null')
  }
  if ('state_snapshot' in input) return fail('state_snapshot is derived by the function, do not send it')
  return pass({
    game_id: game.id,
    sequence_no: input.sequence_no,
    side,
    requested_by_side: input.requested_by_side,
    figure_id: input.figure_id,
    orientation: input.orientation as 0 | 90 | 180 | 270,
    notation: input.notation.trim(),
    overhang_ratio: input.overhang_ratio,
    status: status as MoveStatus,
    closed_rows: (input.closed_rows as number[] | undefined) ?? [],
    duration_ms: (input.duration_ms as number | null | undefined) ?? null,
  })
}

export function validateFinishGame(input: unknown, game: GameRow, callerId: string, isAdmin: boolean): Validation<FinishGameValue> {
  if (!isRecord(input)) return fail('Body must be a JSON object')
  if (input.action !== 'finish_game') return fail('Unexpected action')
  if (game.status !== 'active' && game.status !== 'waiting') return fail('Game is already closed')
  if (!canWriteGame(game, callerId, isAdmin)) return fail('Caller is not a participant of this game')
  if (!isUuid(input.game_id) || input.game_id !== game.id) return fail('game_id does not match the loaded game')
  if (input.winner_side !== 'A' && input.winner_side !== 'B' && input.winner_side !== 'draw') {
    return fail('winner_side must be A, B or draw')
  }
  if (!isInt(input.score_a, 0, Number.MAX_SAFE_INTEGER) || !isInt(input.score_b, 0, Number.MAX_SAFE_INTEGER)) {
    return fail('Scores must be non-negative integers')
  }
  if (input.reason !== undefined && input.reason !== null && (typeof input.reason !== 'string' || input.reason.length > 500)) {
    return fail('reason must be a string up to 500 characters')
  }
  return pass({
    game_id: game.id,
    winner_side: input.winner_side,
    score_a: input.score_a,
    score_b: input.score_b,
    reason: (input.reason as string | null | undefined) ?? null,
  })
}

export function validateFairPlayResponse(
  input: unknown,
  game: GameRow,
  callerId: string,
  isAdmin: boolean,
): Validation<FairPlayValue> {
  if (!isRecord(input)) return fail('Body must be a JSON object')
  if (input.action !== 'respond_fair_play') return fail('Unexpected action')
  if (!canWriteGame(game, callerId, isAdmin)) return fail('Caller is not a participant of this game')
  if (!isUuid(input.confirmation_id)) return fail('confirmation_id must be a UUID')
  if (input.decision !== 'approve' && input.decision !== 'decline') return fail('decision must be approve or decline')
  let side = callerSide(game, callerId)
  if (isAdmin && isSide(input.side)) side = input.side
  if (side === null) return fail('Caller is not a participant of this game')
  return pass({ confirmation_id: input.confirmation_id, decision: input.decision, side })
}

/**
 * Derive the board cache from ACCEPTED loads only. A fair-play move is not a
 * placed cargo until both sides approve; a declined move never lands. Both stay
 * in the audit log (moves table) but must not affect the authoritative board.
 */
export function buildSnapshot(moves: readonly SnapshotMove[], updatedAt?: string): Record<string, unknown> {
  const placed = moves.filter((m) => m.status !== 'pending_fair_play' && m.status !== 'rejected')
  const last = placed.length > 0 ? placed[placed.length - 1] : null
  return {
    version: 1,
    source: 'game-write',
    move_count: placed.length,
    last_sequence_no: last?.sequence_no ?? 0,
    ...(updatedAt ? { updated_at: updatedAt } : {}),
    moves: placed.map((m) => ({
      sequence_no: m.sequence_no,
      side: m.side,
      requested_by_side: m.requested_by_side,
      figure_id: m.figure_id,
      orientation: m.orientation,
      notation: m.notation,
      overhang_ratio: m.overhang_ratio,
      status: m.status,
      closed_rows: [...m.closed_rows],
    })),
  }
}
