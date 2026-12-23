// Pure logic for the Telegram Mini App PvP Edge Function (`tg-pvp`).
//
// Kept free of Deno imports so the web test suite can import it directly.
// Scope:
//   - Telegram.WebApp initData validation (HMAC-SHA256 with the bot token);
//   - PvP state derivation from the games/moves log (shared rules engine);
//   - turn/stage validators: order → place → (fair play verdict) → next order.
//
// Rules canon is NOT re-implemented here: legality, overhang, closed lines,
// dead cells and the 44d exit seal all come from src/engine/rules.ts, exactly as
// in game-write/rulesCheck.ts. A two-player game is symmetric to the bot game:
// each side owns its own 27 figures and its own 15×11 container.
//   order  — active side requests a figure from the opponent's remaining pool
//            (removed from that pool immediately, stored in games.pending_*);
//   place  — the opponent places it in their own container; on success that
//            placer becomes the next orderer;
//   fair_play — a placement with >50 % overhang waits for the other side's
//            approve/decline (decline only vetoes when a clean alternative
//            exists — the same canon as the bot/site);
//   finish — 5 closed rows/columns, sealed exit (44d), pass, or cargo exhausted.

import {
  cellKey,
  checkPlacement,
  closedCols,
  closedRows,
  computeDeadCells,
  computePlacementFromAnchor,
  computePlacementFromDots,
  enumeratePlacements,
  formatNotation,
  parseNotation,
  type Cells,
  type FigureDef,
} from '../../../src/engine/rules.ts'
import { FIGURE_FIXTURE } from '../../../bot/figures.fixture.ts'
import { figuresFromFixture } from '../../../bot/figureGeometry.ts'
import { buildPvpReviewBundle, type ReviewBundle } from '../../../src/lib/matchlog/pvpReview.ts'

const FIGURES: FigureDef[] = figuresFromFixture(FIGURE_FIXTURE)
const BY_ID = new Map(FIGURES.map((f) => [f.id, f]))
const FIGURE_IDS = FIGURES.map((f) => f.id)

export const PVP_MODE = 'tg_pvp'
export const PVP_ROWS = 11
export const WIN_CLOSED_LINES = 5
export const INIT_DATA_MAX_AGE_SECONDS = 24 * 60 * 60

export type Side = 'A' | 'B'
export type PvpStatus = 'waiting' | 'active' | 'finished'
export type PvpStage = 'waiting' | 'order' | 'place' | 'fair_play' | 'finished'
export type PvpWinnerReason = 'five_lines' | 'sealed_exit' | 'pass' | 'cargo' | 'draw'
export type PvpMoveStatus = 'valid' | 'pending_fair_play' | 'rejected' | 'sealed_exit_loss'

export interface PvpGameRow {
  id: string
  mode: string
  status: string
  container_rows: number
  player_a_id: string | null
  player_b_id: string | null
  winner_side: 'A' | 'B' | 'draw' | null
  score_a: number
  score_b: number
  invite_code: string | null
  turn_side: Side | null
  pending_side: Side | null
  pending_figure_id: number | null
  pending_fair_play_move_id: string | null
  last_given_figure_id: number | null
  winner_reason: string | null
  started_at?: string
  ended_at?: string | null
}

export interface PvpMoveRow {
  id?: string
  sequence_no: number
  side: Side
  requested_by_side: Side
  figure_id: number
  orientation: number
  notation: string
  overhang_ratio: number
  status: PvpMoveStatus
  closed_rows: number[]
  created_at?: string
}

export interface GamePatch {
  status?: PvpStatus
  turn_side?: Side | null
  pending_side?: Side | null
  pending_figure_id?: number | null
  pending_fair_play_move_id?: string | null
  last_given_figure_id?: number | null
  winner_side?: Side | 'draw' | null
  winner_reason?: PvpWinnerReason | null
  score_a?: number
  score_b?: number
}

export interface MoveInsert {
  sequence_no: number
  side: Side
  requested_by_side: Side
  figure_id: number
  orientation: 0 | 90 | 180 | 270
  notation: string
  overhang_ratio: number
  status: 'valid' | 'pending_fair_play' | 'sealed_exit_loss'
  closed_rows: number[]
  duration_ms: number | null
}

export function otherSide(side: Side): Side {
  return side === 'A' ? 'B' : 'A'
}

export function sideOf(game: Pick<PvpGameRow, 'player_a_id' | 'player_b_id'>, userId: string | null | undefined): Side | null {
  if (!userId) return null
  if (game.player_a_id === userId) return 'A'
  if (game.player_b_id === userId) return 'B'
  return null
}

// ── Telegram Mini App initData ────────────────────────────────────────────────

export interface MiniAppUser {
  id: number
  first_name: string
  last_name?: string
  username?: string
  language_code?: string
  photo_url?: string
}

export interface InitDataResult {
  ok: boolean
  error?: string
  user?: MiniAppUser
  authDate?: number
  startParam?: string
}

/**
 * Telegram's data-check-string for the Mini App HMAC: every received field
 * except `hash`, sorted by key, `key=<value>` joined by `\n`.
 *
 * IMPORTANT: real Mini App initData also contains `signature` (Ed25519, for
 * third-party validation). That field IS part of the HMAC data-check-string —
 * only the third-party Ed25519 check excludes BOTH `hash` and `signature`.
 * Excluding `signature` here makes every real Mini App fail with
 * "Telegram signature mismatch" (confirmed against @telegram-apps/init-data-node).
 */
export function initDataCheckString(initData: string): string {
  const params = new URLSearchParams(initData)
  const keys: string[] = []
  for (const key of params.keys()) {
    if (key === 'hash') continue
    if (!keys.includes(key)) keys.push(key)
  }
  keys.sort()
  return keys.map((key) => `${key}=${params.get(key) ?? ''}`).join('\n')
}

const utf8 = new TextEncoder()

function toHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function equalHex(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let difference = 0
  for (let i = 0; i < left.length; i += 1) difference |= left.charCodeAt(i) ^ right.charCodeAt(i)
  return difference === 0
}

/**
 * Mini App signature check (core.telegram.org/bots/webapps — validating data):
 *   secret_key = HMAC_SHA256(key="WebAppData", msg=bot_token)
 *   hash       = hex(HMAC_SHA256(key=secret_key, msg=data_check_string))
 * Note the key/data order differs from the Login Widget: here the fixed string
 * "WebAppData" is the HMAC key and the bot token is the message.
 */
export async function verifyInitDataHash(initData: string, botToken: string): Promise<boolean> {
  const params = new URLSearchParams(initData)
  const hash = (params.get('hash') ?? '').toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(hash)) return false
  const secretBase = await crypto.subtle.importKey('raw', utf8.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const secret = await crypto.subtle.sign('HMAC', secretBase, utf8.encode(botToken))
  const dataKey = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', dataKey, utf8.encode(initDataCheckString(initData)))
  return equalHex(toHex(signature), hash)
}

/** Shape + freshness gate followed by the HMAC check. */
export async function validateInitData(
  initData: unknown,
  botToken: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  maxAgeSeconds = INIT_DATA_MAX_AGE_SECONDS,
): Promise<InitDataResult> {
  if (typeof initData !== 'string' || initData.length === 0 || initData.length > 8192) {
    return { ok: false, error: 'Missing Telegram initData' }
  }
  const params = new URLSearchParams(initData)
  const hash = params.get('hash')
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) return { ok: false, error: 'Missing Telegram signature' }
  const authDate = Number(params.get('auth_date'))
  if (!Number.isSafeInteger(authDate) || authDate <= 0) return { ok: false, error: 'Invalid auth_date' }
  if (authDate > nowSeconds + 60) return { ok: false, error: 'auth_date is in the future' }
  if (nowSeconds - authDate > maxAgeSeconds) return { ok: false, error: 'Telegram session expired' }
  if (!(await verifyInitDataHash(initData, botToken))) return { ok: false, error: 'Telegram signature mismatch' }

  const userRaw = params.get('user')
  if (!userRaw) return { ok: false, error: 'Missing Telegram user' }
  let parsedUser: unknown
  try {
    parsedUser = JSON.parse(userRaw)
  } catch {
    return { ok: false, error: 'Invalid Telegram user' }
  }
  if (typeof parsedUser !== 'object' || parsedUser === null || Array.isArray(parsedUser)) {
    return { ok: false, error: 'Invalid Telegram user' }
  }
  const raw = parsedUser as Record<string, unknown>
  const id = Number(raw.id)
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Invalid Telegram user id' }
  const user: MiniAppUser = {
    id,
    first_name: typeof raw.first_name === 'string' ? raw.first_name.slice(0, 128) : '',
  }
  if (typeof raw.last_name === 'string') user.last_name = raw.last_name.slice(0, 128)
  if (typeof raw.username === 'string') user.username = raw.username.slice(0, 128)
  if (typeof raw.language_code === 'string') user.language_code = raw.language_code.slice(0, 16)
  if (typeof raw.photo_url === 'string') user.photo_url = raw.photo_url.slice(0, 512)
  const startParam = params.get('start_param')
  return { ok: true, user, authDate, startParam: startParam || undefined }
}

// ── Invite codes ──────────────────────────────────────────────────────────────

/** 32 unambiguous symbols (no 0/O/1/I); 256 % 32 === 0, so modulo mapping is unbiased. */
export const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const INVITE_LENGTH = 6

export function inviteCodeFromBytes(bytes: Uint8Array, length = INVITE_LENGTH): string {
  if (bytes.length === 0) throw new Error('inviteCodeFromBytes needs at least one byte')
  let out = ''
  for (let i = 0; i < length; i += 1) out += INVITE_ALPHABET[bytes[i % bytes.length] % INVITE_ALPHABET.length]
  return out
}

export function normalizeInviteCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const code = raw.trim().toUpperCase()
  return /^[A-Z0-9]{4,12}$/.test(code) ? code : null
}

// ── Board / state derivation ──────────────────────────────────────────────────

function rowsOf(game: Pick<PvpGameRow, 'container_rows'>): number {
  return game.container_rows === 10 ? 10 : PVP_ROWS
}

/** Cells of a recorded move, reconstructed from its canonical notation. */
export function cellsFromNotation(notation: string, figureId: number, rows = PVP_ROWS): Cells | null {
  const parsed = parseNotation(notation, rows)
  if ('error' in parsed || parsed.figureId !== figureId) return null
  const fig = BY_ID.get(figureId)
  if (!fig) return null
  if (parsed.points.length === 1) return computePlacementFromAnchor(fig, 0, parsed.points[0])
  return computePlacementFromDots(fig, parsed.points)
}

export interface PvpBoardView {
  filled: string[]
  pieces: { id: number; cells: Cells; dotIdx: number[] }[]
  closedRows: number[]
  closedCols: number[]
  score: number
}

/** Rebuild one side's board from ACCEPTED loads only (valid + sealed_exit_loss). */
export function buildBoard(moves: readonly PvpMoveRow[], side: Side, rows: number): PvpBoardView {
  const filled = new Set<string>()
  const pieces: PvpBoardView['pieces'] = []
  for (const m of moves) {
    if (m.side !== side) continue
    if (m.status !== 'valid' && m.status !== 'sealed_exit_loss') continue
    const fig = BY_ID.get(m.figure_id)
    if (!fig) continue
    const cells = cellsFromNotation(m.notation, m.figure_id, rows)
    if (!cells) continue
    for (const [r, c] of cells) filled.add(cellKey(r, c))
    pieces.push({ id: m.figure_id, cells, dotIdx: [...fig.dots] })
  }
  const dead = computeDeadCells(filled, rows)
  const closedRowList = [...closedRows(filled, rows, dead)].sort((a, b) => a - b)
  const closedColList = [...closedCols(filled, rows, dead)].sort((a, b) => a - b)
  return {
    filled: [...filled].sort(),
    pieces,
    closedRows: closedRowList,
    closedCols: closedColList,
    score: closedRowList.length + closedColList.length,
  }
}

/** Figures of `side` not yet requested from it (a pending figure counts as requested). */
export function availableFigures(
  moves: readonly PvpMoveRow[],
  side: Side,
  pendingSide: Side | null,
  pendingFigureId: number | null,
): number[] {
  const used = new Set<number>()
  for (const m of moves) if (m.side === side) used.add(m.figure_id)
  if (pendingSide === side && pendingFigureId != null) used.add(pendingFigureId)
  return FIGURE_IDS.filter((id) => !used.has(id))
}

export function stageOf(game: PvpGameRow): PvpStage {
  if (game.status === 'finished') return 'finished'
  if (game.status === 'waiting') return 'waiting'
  if (game.pending_fair_play_move_id) return 'fair_play'
  if (game.pending_side && game.pending_figure_id != null) return 'place'
  return 'order'
}

export function turnOf(game: PvpGameRow): Side | null {
  const stage = stageOf(game)
  if (stage === 'finished' || stage === 'waiting') return null
  if (stage === 'fair_play') return otherSide(game.pending_side as Side)
  if (stage === 'place') return game.pending_side
  return game.turn_side ?? 'A'
}

export interface PvpFairPlayView {
  moveId: string
  overhangPct: number
  notation: string
  cells: Cells
  judge: Side
}

export interface PvpPendingView {
  side: Side
  figureId: number
  fairPlay?: PvpFairPlayView
}

export interface PvpMoveView {
  id: string | null
  sequenceNo: number
  side: Side
  requestedBySide: Side
  figureId: number
  notation: string
  status: PvpMoveStatus
  overhangPct: number
  closedRows: number[]
  createdAt: string | null
}

export interface PvpStateView {
  gameId: string
  code: string
  status: PvpStatus
  mode: string
  rows: number
  stage: PvpStage
  turn: Side | null
  pending: PvpPendingView | null
  boards: { A: PvpBoardView; B: PvpBoardView }
  available: { A: number[]; B: number[] }
  lastGivenFigureId: number | null
  scores: { A: number; B: number }
  moves: PvpMoveView[]
  result: { winner: Side | 'draw' | null; reason: PvpWinnerReason | null } | null
  rev: string
}

/** Derive everything the Mini App renders from the games row + move log. */
export function deriveState(game: PvpGameRow, moves: readonly PvpMoveRow[]): PvpStateView {
  const rows = rowsOf(game)
  const ordered = [...moves].sort((a, b) => a.sequence_no - b.sequence_no)
  const stage = stageOf(game)
  const turn = turnOf(game)
  const boards = { A: buildBoard(ordered, 'A', rows), B: buildBoard(ordered, 'B', rows) }
  const available = {
    A: availableFigures(ordered, 'A', game.pending_side, game.pending_figure_id),
    B: availableFigures(ordered, 'B', game.pending_side, game.pending_figure_id),
  }

  let pending: PvpPendingView | null = null
  if ((stage === 'place' || stage === 'fair_play') && game.pending_side && game.pending_figure_id != null) {
    pending = { side: game.pending_side, figureId: game.pending_figure_id }
    if (stage === 'fair_play' && game.pending_fair_play_move_id) {
      const move = ordered.find((m) => m.id === game.pending_fair_play_move_id)
      if (move) {
        pending.fairPlay = {
          moveId: move.id ?? game.pending_fair_play_move_id,
          overhangPct: Math.round(move.overhang_ratio * 100),
          notation: move.notation,
          cells: cellsFromNotation(move.notation, move.figure_id, rows) ?? [],
          judge: otherSide(game.pending_side),
        }
      }
    }
  }

  const finished = game.status === 'finished'
  const scores = finished
    ? { A: game.score_a, B: game.score_b }
    : { A: boards.A.score, B: boards.B.score }

  const rev = [
    ordered.length,
    game.status,
    game.turn_side ?? '',
    game.pending_side ?? '',
    game.pending_figure_id ?? '',
    game.pending_fair_play_move_id ?? '',
    game.last_given_figure_id ?? '',
    game.winner_side ?? '',
    game.score_a,
    game.score_b,
  ].join(':')

  return {
    gameId: game.id,
    code: game.invite_code ?? '',
    status: (finished ? 'finished' : game.status === 'waiting' ? 'waiting' : 'active') as PvpStatus,
    mode: game.mode,
    rows,
    stage,
    turn,
    pending,
    boards,
    available,
    lastGivenFigureId: game.last_given_figure_id,
    scores,
    moves: ordered.map((m) => ({
      id: m.id ?? null,
      sequenceNo: m.sequence_no,
      side: m.side,
      requestedBySide: m.requested_by_side,
      figureId: m.figure_id,
      notation: m.notation,
      status: m.status,
      overhangPct: Math.round(m.overhang_ratio * 100),
      closedRows: [...m.closed_rows],
      createdAt: m.created_at ?? null,
    })),
    result: finished
      ? { winner: game.winner_side, reason: (game.winner_reason as PvpWinnerReason | null) ?? null }
      : null,
    rev,
  }
}

/** Canonical `puzzlestow-match-bundle` for an intermediate or final PvP log. */
export function buildReviewBundle(
  game: Pick<PvpGameRow, 'id' | 'started_at' | 'container_rows'>,
  moves: readonly PvpMoveRow[],
): ReviewBundle | null {
  return buildPvpReviewBundle(
    { id: game.id, startedAt: game.started_at, rows: game.container_rows },
    moves.map((m) => ({
      sequenceNo: m.sequence_no,
      side: m.side,
      figureId: m.figure_id,
      notation: m.notation,
      overhangRatio: Number(m.overhang_ratio),
      status: m.status,
      createdAt: m.created_at,
    })),
  )
}

/**
 * Derive the games.state_snapshot cache from ACCEPTED loads only, mirroring
 * game-write/logic.ts buildSnapshot (pending fair play / rejected never land).
 * Also autosaves `review_bundle` (canonical puzzle-match-bundle) so an
 * intermediate or final state can be restored and reviewed on the site.
 */
export function buildSnapshot(
  moves: readonly PvpMoveRow[],
  updatedAt?: string,
  game?: Pick<PvpGameRow, 'id' | 'started_at' | 'container_rows'>,
): Record<string, unknown> {
  const placed = moves.filter((m) => m.status !== 'pending_fair_play' && m.status !== 'rejected')
  const last = placed.length > 0 ? placed[placed.length - 1] : null
  const reviewBundle = game ? buildReviewBundle(game, placed) : null
  return {
    version: 1,
    source: 'tg-pvp',
    move_count: placed.length,
    last_sequence_no: last?.sequence_no ?? 0,
    ...(updatedAt ? { updated_at: updatedAt } : {}),
    ...(reviewBundle ? { review_bundle: reviewBundle } : {}),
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

// ── Turn transitions ──────────────────────────────────────────────────────────

export type OrderPlan = { ok: true; patch: GamePatch } | { ok: false; error: string }

/** Request a figure for the opponent (stage 'order'). */
export function planOrder(game: PvpGameRow, moves: readonly PvpMoveRow[], actor: Side, figureId: number): OrderPlan {
  if (game.status !== 'active') return { ok: false, error: 'Game is not active' }
  if (stageOf(game) !== 'order') return { ok: false, error: 'It is not the ordering stage' }
  if (turnOf(game) !== actor) return { ok: false, error: 'Not your turn' }
  if (!Number.isInteger(figureId) || figureId < 1 || figureId > 27) return { ok: false, error: 'Invalid figure' }
  const opp = otherSide(actor)
  const avail = availableFigures(moves, opp, game.pending_side, game.pending_figure_id)
  if (!avail.includes(figureId)) return { ok: false, error: 'Figure is not available' }
  if (game.last_given_figure_id === figureId) {
    return { ok: false, error: 'This figure cannot be requested back immediately' }
  }
  return {
    ok: true,
    patch: {
      turn_side: opp,
      pending_side: opp,
      pending_figure_id: figureId,
      last_given_figure_id: figureId,
    },
  }
}

export type PlacementPlan =
  | { ok: true; kind: 'fair_play'; move: MoveInsert; patch: GamePatch }
  | { ok: true; kind: 'placed'; move: MoveInsert; patch: GamePatch }
  | { ok: false; error: string }

function finishedPatch(
  winner: Side | 'draw',
  reason: PvpWinnerReason,
  scoreA: number,
  scoreB: number,
  lastGiven: number | null,
): GamePatch {
  return {
    status: 'finished',
    winner_side: winner,
    winner_reason: reason,
    score_a: scoreA,
    score_b: scoreB,
    turn_side: null,
    pending_side: null,
    pending_figure_id: null,
    pending_fair_play_move_id: null,
    ...(lastGiven != null ? { last_given_figure_id: lastGiven } : {}),
  }
}

/**
 * Outcome of a legal placement that is now applied (no fair-play wait): computes
 * the new scores and whether this load ends the game (44d seal, 5 closed lines,
 * or both cargo pools exhausted).
 */
function settlePlacement(
  game: PvpGameRow,
  moves: readonly PvpMoveRow[],
  actor: Side,
  figId: number,
  notation: string,
  overhangRatio: number,
  closedRowList: number[],
  closedColList: number[],
  sealsExit: boolean,
  sequenceNo: number,
): { move: Omit<MoveInsert, 'status'> & { status: 'valid' | 'sealed_exit_loss' }; patch: GamePatch } {
  const status: 'valid' | 'sealed_exit_loss' = sealsExit ? 'sealed_exit_loss' : 'valid'
  const move: Omit<MoveInsert, 'status'> & { status: 'valid' | 'sealed_exit_loss' } = {
    sequence_no: sequenceNo,
    side: actor,
    requested_by_side: otherSide(actor),
    figure_id: figId,
    orientation: 0,
    notation,
    overhang_ratio: overhangRatio,
    status,
    closed_rows: closedRowList,
    duration_ms: null,
  }
  const rows = rowsOf(game)
  const boards = { A: buildBoard(moves, 'A', rows), B: buildBoard(moves, 'B', rows) }
  const scoreAfter = closedRowList.length + closedColList.length
  const otherScore = boards[otherSide(actor)].score
  const activeScoreA = actor === 'A' ? scoreAfter : otherScore
  const activeScoreB = actor === 'B' ? scoreAfter : otherScore

  if (sealsExit) {
    const scoreA = actor === 'A' ? scoreAfter : WIN_CLOSED_LINES
    const scoreB = actor === 'B' ? scoreAfter : WIN_CLOSED_LINES
    return { move, patch: finishedPatch(otherSide(actor), 'sealed_exit', scoreA, scoreB, figId) }
  }
  if (scoreAfter >= WIN_CLOSED_LINES) {
    return { move, patch: finishedPatch(actor, 'five_lines', activeScoreA, activeScoreB, figId) }
  }
  // Cargo exhausted: both pools empty once this load is in the log.
  const afterMoves: PvpMoveRow[] = [...moves, move]
  const availA = availableFigures(afterMoves, 'A', null, null)
  const availB = availableFigures(afterMoves, 'B', null, null)
  if (availA.length === 0 && availB.length === 0) {
    const winner: Side | 'draw' = activeScoreA > activeScoreB ? 'A' : activeScoreB > activeScoreA ? 'B' : 'draw'
    const reason: PvpWinnerReason = winner === 'draw' ? 'draw' : 'cargo'
    return { move, patch: finishedPatch(winner, reason, activeScoreA, activeScoreB, figId) }
  }
  return {
    move,
    patch: {
      turn_side: actor,
      pending_side: null,
      pending_figure_id: null,
      pending_fair_play_move_id: null,
      last_given_figure_id: figId,
      score_a: activeScoreA,
      score_b: activeScoreB,
    },
  }
}

/** Place the pending figure in the actor's own container (stage 'place'). */
export function planPlacement(
  game: PvpGameRow,
  moves: readonly PvpMoveRow[],
  actor: Side,
  notationRaw: string,
  durationMs: number | null = null,
): PlacementPlan {
  if (game.status !== 'active') return { ok: false, error: 'Game is not active' }
  if (game.pending_figure_id == null || !game.pending_side) return { ok: false, error: 'No figure is waiting to be placed' }
  if (game.pending_fair_play_move_id) return { ok: false, error: 'Fair-play decision is pending' }
  if (game.pending_side !== actor || turnOf(game) !== actor) return { ok: false, error: 'Not your turn' }

  const rows = rowsOf(game)
  const figId = game.pending_figure_id
  const fig = BY_ID.get(figId)
  if (!fig) return { ok: false, error: 'Unknown figure' }
  const notation = typeof notationRaw === 'string' ? notationRaw.trim() : ''
  if (!notation || notation.length > 200) return { ok: false, error: 'Invalid notation' }
  const parsed = parseNotation(notation, rows)
  if ('error' in parsed) return { ok: false, error: `Invalid notation: ${parsed.error}` }
  if (parsed.figureId !== figId) return { ok: false, error: 'Notation is for another figure' }
  const cells = parsed.points.length >= 2
    ? computePlacementFromDots(fig, parsed.points)
    : computePlacementFromAnchor(fig, 0, parsed.points[0])
  if (!cells) return { ok: false, error: 'Notation does not match this figure’s reference dots' }

  const canonical = formatNotation(fig.id, parsed.points, rows)
  const filled = new Set(buildBoard(moves, actor, rows).filled)
  const check = checkPlacement(cells, filled, rows)
  if (!check.ok && !check.needsFairPlay) return { ok: false, error: check.reason ?? 'Illegal placement' }

  const next = new Set(filled)
  for (const [r, c] of cells) next.add(cellKey(r, c))
  const dead = computeDeadCells(next, rows)
  const closedRowList = [...closedRows(next, rows, dead)].sort((a, b) => a - b)
  const closedColList = [...closedCols(next, rows, dead)]
  const sequenceNo = moves.reduce((max, m) => Math.max(max, m.sequence_no), 0) + 1
  const overhangRatio = check.overhangRatio ?? 0

  if (!check.ok && check.needsFairPlay) {
    const move: MoveInsert = {
      sequence_no: sequenceNo,
      side: actor,
      requested_by_side: otherSide(actor),
      figure_id: figId,
      orientation: 0,
      notation: canonical,
      overhang_ratio: overhangRatio,
      status: 'pending_fair_play',
      closed_rows: closedRowList,
      duration_ms: durationMs,
    }
    return { ok: true, kind: 'fair_play', move, patch: { turn_side: otherSide(actor) } }
  }

  const settled = settlePlacement(
    game, moves, actor, figId, canonical, overhangRatio,
    closedRowList, closedColList, check.sealsExit === true, sequenceNo,
  )
  settled.move.duration_ms = durationMs
  return { ok: true, kind: 'placed', move: settled.move, patch: settled.patch }
}

export type FairPlayPlan =
  | {
    ok: true
    kind: 'approved' | 'rejected'
    moveId: string
    moveStatus: 'valid' | 'sealed_exit_loss' | 'rejected'
    confirmationStatus: 'approved' | 'declined'
    overridden: boolean
    patch: GamePatch
  }
  | { ok: false; error: string }

/** Judge a pending fair-play placement (stage 'fair_play', judge = opponent of placer). */
export function planFairPlay(
  game: PvpGameRow,
  moves: readonly PvpMoveRow[],
  judge: Side,
  decision: 'approve' | 'decline',
): FairPlayPlan {
  if (game.status !== 'active') return { ok: false, error: 'Game is not active' }
  const moveId = game.pending_fair_play_move_id
  if (!moveId) return { ok: false, error: 'No fair-play decision is pending' }
  const placer = game.pending_side
  const figId = game.pending_figure_id
  if (!placer || figId == null) return { ok: false, error: 'No figure is waiting to be placed' }
  if (otherSide(placer) !== judge || turnOf(game) !== judge) return { ok: false, error: 'Not your turn' }
  const move = moves.find((m) => m.id === moveId)
  if (!move || move.status !== 'pending_fair_play') return { ok: false, error: 'Fair-play move not found' }
  const rows = rowsOf(game)
  const fig = BY_ID.get(figId)
  if (!fig) return { ok: false, error: 'Unknown figure' }
  const cells = cellsFromNotation(move.notation, figId, rows)
  if (!cells) return { ok: false, error: 'Fair-play move has an unreadable notation' }
  const filled = new Set(buildBoard(moves, placer, rows).filled)

  if (decision === 'decline') {
    // Same canon as the bot/site: the veto only applies while a fair-play-clean
    // alternative actually exists; otherwise the only legal spot stands.
    const cleanAlternative = enumeratePlacements(fig, filled, rows).length > 0
    if (cleanAlternative) {
      return {
        ok: true,
        kind: 'rejected',
        moveId,
        moveStatus: 'rejected',
        confirmationStatus: 'declined',
        overridden: false,
        patch: {
          pending_fair_play_move_id: null,
          turn_side: placer,
          pending_side: placer,
          pending_figure_id: figId,
        },
      }
    }
  }

  const check = checkPlacement(cells, filled, rows, true)
  if (!check.ok) return { ok: false, error: check.reason ?? 'Placement is no longer legal' }
  const next = new Set(filled)
  for (const [r, c] of cells) next.add(cellKey(r, c))
  const dead = computeDeadCells(next, rows)
  const closedRowList = [...closedRows(next, rows, dead)].sort((a, b) => a - b)
  const closedColList = [...closedCols(next, rows, dead)]
  const settled = settlePlacement(
    game, moves, placer, figId, move.notation, move.overhang_ratio,
    closedRowList, closedColList, check.sealsExit === true, move.sequence_no,
  )
  return {
    ok: true,
    kind: 'approved',
    moveId,
    moveStatus: settled.move.status,
    confirmationStatus: 'approved',
    overridden: decision === 'decline',
    patch: settled.patch,
  }
}

export type PassPlan = { ok: true; patch: GamePatch } | { ok: false; error: string }

/** The placer admits they cannot place the pending figure and loses. */
export function planPass(game: PvpGameRow, moves: readonly PvpMoveRow[], actor: Side): PassPlan {
  if (game.status !== 'active') return { ok: false, error: 'Game is not active' }
  if (game.pending_figure_id == null || !game.pending_side) return { ok: false, error: 'No figure is waiting to be placed' }
  if (game.pending_fair_play_move_id) return { ok: false, error: 'Fair-play decision is pending' }
  if (game.pending_side !== actor || turnOf(game) !== actor) return { ok: false, error: 'Not your turn' }
  const rows = rowsOf(game)
  const boards = { A: buildBoard(moves, 'A', rows), B: buildBoard(moves, 'B', rows) }
  const actorScore = boards[actor].score
  const scoreA = actor === 'A' ? actorScore : WIN_CLOSED_LINES
  const scoreB = actor === 'B' ? actorScore : WIN_CLOSED_LINES
  return {
    ok: true,
    patch: finishedPatch(otherSide(actor), 'pass', scoreA, scoreB, null),
  }
}
