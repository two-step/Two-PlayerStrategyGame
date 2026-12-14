// Mini App PvP Edge Function (`tg-pvp`) — pure logic tests.
// initData HMAC is checked against an independent node:crypto implementation;
// turn transitions run the shared src/engine/rules.ts on real move logs.
import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  INIT_DATA_MAX_AGE_SECONDS,
  buildBoard,
  deriveState,
  initDataCheckString,
  inviteCodeFromBytes,
  normalizeInviteCode,
  planFairPlay,
  planOrder,
  planPass,
  planPlacement,
  sideOf,
  validateInitData,
  verifyInitDataHash,
  type PvpGameRow,
  type PvpMoveRow,
} from '../../supabase/functions/tg-pvp/logic.ts'
import { FIGURE_FIXTURE } from '../../bot/figures.fixture.ts'
import { figuresFromFixture } from '../../bot/figureGeometry.ts'
import { enumerateAllLegal, enumeratePlacements, formatNotation, type Cells } from '../../src/engine/rules.ts'

const NOW = 1_800_000_000
const BOT_TOKEN = '123456:test-bot-token'
const FIGURES = figuresFromFixture(FIGURE_FIXTURE)

function signInitFields(fields: Record<string, string>, token = BOT_TOKEN, excludeSignature = false): string {
  const check = Object.keys(fields)
    .filter((key) => key !== 'hash' && !(excludeSignature && key === 'signature'))
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join('\n')
  const secret = createHmac('sha256', 'WebAppData').update(token).digest()
  return createHmac('sha256', secret).update(check).digest('hex')
}

function makeInitData(
  user: Record<string, unknown> = { id: 42, first_name: 'Sergey', username: 'lodar', language_code: 'ru' },
  overrides: Record<string, string> = {},
  token = BOT_TOKEN,
): string {
  const fields: Record<string, string> = {
    query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
    user: JSON.stringify(user),
    auth_date: String(NOW),
    signature: 'third-party-ed25519-signature',
    ...overrides,
  }
  const hash = signInitFields(fields, token)
  return new URLSearchParams({ ...fields, hash }).toString()
}

function notationFor(figureId: number, cells: Cells): string {
  const fig = FIGURES.find((f) => f.id === figureId)
  if (!fig) throw new Error(`no figure ${figureId}`)
  return formatNotation(figureId, fig.dots.map((i) => ({ r: cells[i][0], c: cells[i][1] })), 11)
}

function newGame(overrides: Partial<PvpGameRow> = {}): PvpGameRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    mode: 'tg_pvp',
    status: 'active',
    container_rows: 11,
    player_a_id: 'user-a',
    player_b_id: 'user-b',
    winner_side: null,
    score_a: 0,
    score_b: 0,
    invite_code: 'ABCDEF',
    turn_side: 'A',
    pending_side: null,
    pending_figure_id: null,
    pending_fair_play_move_id: null,
    last_given_figure_id: null,
    winner_reason: null,
    ...overrides,
  }
}

function move(partial: Partial<PvpMoveRow> & Pick<PvpMoveRow, 'sequence_no' | 'side' | 'figure_id' | 'notation'>): PvpMoveRow {
  return {
    requested_by_side: partial.side === 'A' ? 'B' : 'A',
    orientation: 0,
    overhang_ratio: 0,
    status: 'valid',
    closed_rows: [],
    ...partial,
  }
}

// ── initData ──────────────────────────────────────────────────────────────────

describe('tg-pvp initData validation', () => {
  it('builds the sorted data-check-string without hash but WITH signature', () => {
    const initData = new URLSearchParams({
      query_id: 'Q',
      user: '{"id":42}',
      auth_date: '123',
      signature: 'sig',
      hash: 'f'.repeat(64),
    }).toString()
    expect(initDataCheckString(initData)).toBe('auth_date=123\nquery_id=Q\nsignature=sig\nuser={"id":42}')
  })

  it('accepts a correctly signed fresh initData and parses the user', async () => {
    const initData = makeInitData()
    expect(await verifyInitDataHash(initData, BOT_TOKEN)).toBe(true)
    const checked = await validateInitData(initData, BOT_TOKEN, NOW + 60)
    expect(checked.ok).toBe(true)
    expect(checked.user).toMatchObject({ id: 42, first_name: 'Sergey', username: 'lodar', language_code: 'ru' })
    expect(checked.authDate).toBe(NOW)
  })

  it('includes the Ed25519 signature field in the HMAC check (real Mini App payload)', async () => {
    // Telegram Desktop/Mobile always sends `signature` in initData. The HMAC
    // hash covers it; only the third-party Ed25519 check excludes it.
    const fields = {
      query_id: 'AAHdF6IQAAAAAN0XohDhrOrc',
      user: JSON.stringify({ id: 42, first_name: 'Sergey' }),
      auth_date: String(NOW),
      signature: 'real-ed25519-signature-base64url',
    }
    const good = new URLSearchParams({ ...fields, hash: signInitFields(fields) }).toString()
    expect(await verifyInitDataHash(good, BOT_TOKEN)).toBe(true)
    // The old wrong derivation (excluding signature) must be rejected.
    const wrong = new URLSearchParams({ ...fields, hash: signInitFields(fields, BOT_TOKEN, true) }).toString()
    expect(await verifyInitDataHash(wrong, BOT_TOKEN)).toBe(false)
  })

  it('rejects a signature made with another bot token or tampered fields', async () => {
    const otherToken = makeInitData(undefined, {}, '999:other-token')
    expect(await verifyInitDataHash(otherToken, BOT_TOKEN)).toBe(false)
    const checked = await validateInitData(otherToken, BOT_TOKEN, NOW)
    expect(checked).toMatchObject({ ok: false, error: 'Telegram signature mismatch' })

    const initData = makeInitData()
    const tampered = initData.replace(encodeURIComponent('Sergey'), encodeURIComponent('Mallory'))
    expect(await verifyInitDataHash(tampered, BOT_TOKEN)).toBe(false)
  })

  it('rejects expired, future, unsigned and malformed payloads', async () => {
    const initData = makeInitData()
    expect((await validateInitData(initData, BOT_TOKEN, NOW + INIT_DATA_MAX_AGE_SECONDS + 1)).error).toBe('Telegram session expired')
    expect((await validateInitData(makeInitData(undefined, { auth_date: String(NOW + 3600) }), BOT_TOKEN, NOW)).error).toBe('auth_date is in the future')
    expect((await validateInitData('', BOT_TOKEN, NOW)).ok).toBe(false)
    expect((await validateInitData('user=%7B%7D&auth_date=1', BOT_TOKEN, NOW)).error).toBe('Missing Telegram signature')
    const noUser = new URLSearchParams({ auth_date: String(NOW) })
    const hash = signInitFields({ auth_date: String(NOW) })
    noUser.set('hash', hash)
    expect((await validateInitData(noUser.toString(), BOT_TOKEN, NOW)).error).toBe('Missing Telegram user')
  })

  it('reads start_param from initData', async () => {
    const initData = makeInitData(undefined, { start_param: 'K7M2QX' })
    const checked = await validateInitData(initData, BOT_TOKEN, NOW)
    expect(checked.ok).toBe(true)
    expect(checked.startParam).toBe('K7M2QX')
  })
})

// ── helpers ───────────────────────────────────────────────────────────────────

describe('tg-pvp helpers', () => {
  it('generates unambiguous invite codes and normalizes input', () => {
    const code = inviteCodeFromBytes(new Uint8Array([0, 1, 2, 3, 4, 5]))
    expect(code).toHaveLength(6)
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
    expect(normalizeInviteCode('  k7m2qx ')).toBe('K7M2QX')
    expect(normalizeInviteCode('ab')).toBeNull()
    expect(normalizeInviteCode(42)).toBeNull()
  })

  it('maps users to sides', () => {
    const game = newGame()
    expect(sideOf(game, 'user-a')).toBe('A')
    expect(sideOf(game, 'user-b')).toBe('B')
    expect(sideOf(game, 'stranger')).toBeNull()
  })
})

// ── order / place flow ────────────────────────────────────────────────────────

describe('tg-pvp order and place transitions', () => {
  it('A orders a figure for B, then B places it and becomes the next orderer', () => {
    const game = newGame()
    const order = planOrder(game, [], 'A', 2)
    expect(order.ok).toBe(true)
    if (!order.ok) return
    expect(order.patch).toEqual({
      turn_side: 'B', pending_side: 'B', pending_figure_id: 2, last_given_figure_id: 2,
    })

    const afterOrder = newGame(order.patch)
    const moves: PvpMoveRow[] = []
    const state1 = deriveState(afterOrder, moves)
    expect(state1.stage).toBe('place')
    expect(state1.turn).toBe('B')
    expect(state1.pending).toMatchObject({ side: 'B', figureId: 2 })
    expect(state1.available.B).not.toContain(2)
    expect(state1.available.A).toContain(2)

    // Wrong actor cannot place.
    const wrong = planPlacement(afterOrder, moves, 'A', '02A0A1')
    expect(wrong).toMatchObject({ ok: false, error: 'Not your turn' })

    const placed = planPlacement(afterOrder, moves, 'B', '02A0A1')
    expect(placed.ok).toBe(true)
    if (!placed.ok || placed.kind !== 'placed') return
    expect(placed.move).toMatchObject({ sequence_no: 1, side: 'B', requested_by_side: 'A', figure_id: 2, status: 'valid' })
    expect(placed.patch).toMatchObject({
      turn_side: 'B', pending_side: null, pending_figure_id: null,
      pending_fair_play_move_id: null, last_given_figure_id: 2, score_a: 0, score_b: 0,
    })

    const afterPlace = newGame(placed.patch)
    const placedMove = move({ sequence_no: 1, side: 'B', figure_id: 2, notation: placed.move.notation })
    const state2 = deriveState(afterPlace, [placedMove])
    expect(state2.stage).toBe('order')
    expect(state2.turn).toBe('B')
    expect(state2.boards.B.pieces).toHaveLength(1)
    expect(state2.boards.B.filled).toEqual(['10,0', '10,1'])

    // Anti-repeat: B cannot immediately request the figure B just placed (2).
    const back = planOrder(afterPlace, [placedMove], 'B', 2)
    expect(back).toMatchObject({ ok: false, error: 'This figure cannot be requested back immediately' })
    const next = planOrder(afterPlace, [placedMove], 'B', 3)
    expect(next.ok).toBe(true)
    if (next.ok) expect(next.patch).toMatchObject({ turn_side: 'A', pending_side: 'A', pending_figure_id: 3 })
  })

  it('rejects out-of-turn orders, unknown or already requested figures', () => {
    const game = newGame()
    expect(planOrder(game, [], 'B', 2)).toMatchObject({ ok: false, error: 'Not your turn' })
    expect(planOrder(game, [], 'A', 0)).toMatchObject({ ok: false, error: 'Invalid figure' })
    expect(planOrder(game, [], 'A', 28)).toMatchObject({ ok: false, error: 'Invalid figure' })
    const afterOrder = newGame({ turn_side: 'B', pending_side: 'B', pending_figure_id: 2 })
    expect(planOrder(afterOrder, [], 'B', 3)).toMatchObject({ ok: false, error: 'It is not the ordering stage' })
    const used = [move({ sequence_no: 1, side: 'B', figure_id: 5, notation: '05A0A4' })]
    const game2 = newGame({ turn_side: 'A' })
    expect(planOrder(game2, used, 'A', 5)).toMatchObject({ ok: false, error: 'Figure is not available' })
  })

  it('rejects a placement for another figure, malformed notation or an illegal spot', () => {
    const game = newGame({ turn_side: 'B', pending_side: 'B', pending_figure_id: 2 })
    expect(planPlacement(game, [], 'B', '03A0A2')).toMatchObject({ ok: false, error: 'Notation is for another figure' })
    expect(planPlacement(game, [], 'B', 'nonsense')).toMatchObject({ ok: false })
    // Domino cannot float: A5/A6? bottom row is supported; put it at the top.
    expect(planPlacement(game, [], 'B', '02K0K1')).toMatchObject({ ok: false })
  })
})

// ── fair play ─────────────────────────────────────────────────────────────────

describe('tg-pvp fair play (overhang > 50 %)', () => {
  it('V pentomino standing on its tip (17A0C2) asks for fair play; decline vetoes when a clean spot exists', () => {
    const game = newGame({ turn_side: 'B', pending_side: 'B', pending_figure_id: 17 })
    const ask = planPlacement(game, [], 'B', '17A0C2')
    expect(ask.ok).toBe(true)
    if (!ask.ok) return
    expect(ask.kind).toBe('fair_play')
    expect(ask.move).toMatchObject({ figure_id: 17, status: 'pending_fair_play', side: 'B', requested_by_side: 'A' })
    expect(ask.move.overhang_ratio).toBeGreaterThan(0.5)
    expect(ask.patch).toEqual({ turn_side: 'A' })

    const pendingMove = move({
      id: 'move-fp-1', sequence_no: 1, side: 'B', figure_id: 17,
      notation: ask.move.notation, status: 'pending_fair_play', overhang_ratio: ask.move.overhang_ratio,
    })
    const fpGame = newGame({ ...ask.patch, pending_side: 'B', pending_figure_id: 17, pending_fair_play_move_id: 'move-fp-1' })
    const fpState = deriveState(fpGame, [pendingMove])
    expect(fpState.stage).toBe('fair_play')
    expect(fpState.turn).toBe('A')
    expect(fpState.pending?.fairPlay).toMatchObject({ moveId: 'move-fp-1', judge: 'A', overhangPct: 67 })
    // The pending load is not on the board yet.
    expect(fpState.boards.B.filled).toEqual([])

    // Placer cannot judge their own overhang.
    expect(planFairPlay(fpGame, [pendingMove], 'B', 'approve')).toMatchObject({ ok: false, error: 'Not your turn' })

    const declined = planFairPlay(fpGame, [pendingMove], 'A', 'decline')
    expect(declined).toMatchObject({
      ok: true, kind: 'rejected', moveStatus: 'rejected', confirmationStatus: 'declined', overridden: false,
    })
    if (!declined.ok) return
    expect(declined.patch).toMatchObject({
      pending_fair_play_move_id: null, turn_side: 'B', pending_side: 'B', pending_figure_id: 17,
    })

    // B retries with a clean placement (arm on the floor, 0 % overhang).
    const retry = planPlacement(newGame({ ...declined.patch }), [pendingMove], 'B', '17A2C0')
    expect(retry.ok).toBe(true)
    if (retry.ok) expect(retry.kind).toBe('placed')
  })

  it('approving the overhang lands the load and hands the turn to the placer', () => {
    const ask = planPlacement(newGame({ turn_side: 'B', pending_side: 'B', pending_figure_id: 17 }), [], 'B', '17A0C2')
    if (!ask.ok) throw new Error('expected fair play')
    const pendingMove = move({
      id: 'move-fp-2', sequence_no: 1, side: 'B', figure_id: 17,
      notation: ask.move.notation, status: 'pending_fair_play', overhang_ratio: ask.move.overhang_ratio,
    })
    const fpGame = newGame({ ...ask.patch, pending_side: 'B', pending_figure_id: 17, pending_fair_play_move_id: 'move-fp-2' })
    const approved = planFairPlay(fpGame, [pendingMove], 'A', 'approve')
    expect(approved).toMatchObject({ ok: true, kind: 'approved', moveStatus: 'valid', confirmationStatus: 'approved', overridden: false })
    if (!approved.ok) return
    expect(approved.patch).toMatchObject({
      turn_side: 'B', pending_side: null, pending_figure_id: null,
      pending_fair_play_move_id: null, last_given_figure_id: 17,
    })
    const after = deriveState(newGame({ ...approved.patch }), [{ ...pendingMove, status: 'valid' }])
    expect(after.stage).toBe('order')
    expect(after.boards.B.pieces).toHaveLength(1)
  })

  it('decline is overridden when no fair-play-clean placement exists (only the overhang spot is legal)', () => {
    // Board: columns 3..14 filled for rows K..B (0..9) plus A1 — the only legal
    // spots left for F17 are its two 67 % tip-standings; 17A0C2 is one of them.
    const filledMoves: PvpMoveRow[] = []
    let seq = 0
    const push = (figureId: number, cells: Cells) => {
      seq += 1
      filledMoves.push(move({ sequence_no: seq, side: 'B', figure_id: figureId, notation: notationFor(figureId, cells) }))
    }
    for (let r = 0; r <= 9; r += 1) {
      push(5, [[r, 3], [r, 4], [r, 5], [r, 6], [r, 7]])
      push(5, [[r, 8], [r, 9], [r, 10], [r, 11], [r, 12]])
      push(2, [[r, 13], [r, 14]])
    }
    push(1, [[10, 1]])
    const board = buildBoard(filledMoves, 'B', 11)
    expect(board.filled).toContain('10,1')
    expect(board.filled).not.toContain('10,0')
    expect(board.filled).not.toContain('8,1')
    expect(board.score).toBe(0)

    const overhangCells: Cells = [[8, 0], [8, 1], [8, 2], [9, 0], [10, 0]]
    const notation = notationFor(17, overhangCells)
    expect(notation).toBe('17A0C2')
    const pendingGame = newGame({ turn_side: 'B', pending_side: 'B', pending_figure_id: 17 })
    const ask = planPlacement(pendingGame, filledMoves, 'B', notation)
    expect(ask.ok).toBe(true)
    if (!ask.ok) return
    expect(ask.kind).toBe('fair_play')

    const pendingMove = move({
      id: 'move-fp-3', sequence_no: seq + 1, side: 'B', figure_id: 17,
      notation: ask.move.notation, status: 'pending_fair_play', overhang_ratio: ask.move.overhang_ratio,
    })
    const fpGame = newGame({
      turn_side: 'A', pending_side: 'B', pending_figure_id: 17,
      pending_fair_play_move_id: 'move-fp-3', last_given_figure_id: 17,
    })
    const declined = planFairPlay(fpGame, [...filledMoves, pendingMove], 'A', 'decline')
    expect(declined).toMatchObject({
      ok: true, kind: 'approved', moveStatus: 'valid', confirmationStatus: 'approved', overridden: true,
    })
    if (!declined.ok) return
    expect(declined.patch).toMatchObject({
      turn_side: 'B', pending_side: null, pending_figure_id: null, pending_fair_play_move_id: null,
    })
  })
})

// ── end conditions ────────────────────────────────────────────────────────────

describe('tg-pvp end conditions', () => {
  it('44d: a load that seals the exit to A0 loses immediately (04D0A0)', () => {
    const game = newGame({ turn_side: 'B', pending_side: 'B', pending_figure_id: 4 })
    const placed = planPlacement(game, [], 'B', '04D0A0')
    expect(placed.ok).toBe(true)
    if (!placed.ok || placed.kind !== 'placed') return
    expect(placed.move.status).toBe('sealed_exit_loss')
    expect(placed.patch).toMatchObject({
      status: 'finished', winner_side: 'A', winner_reason: 'sealed_exit', score_a: 5, score_b: 0,
      turn_side: null, pending_side: null, pending_figure_id: null,
    })
    const state = deriveState(newGame({ ...placed.patch }), [{ ...placed.move }])
    expect(state.stage).toBe('finished')
    expect(state.result).toEqual({ winner: 'A', reason: 'sealed_exit' })
    expect(state.scores).toEqual({ A: 5, B: 0 })
  })

  it('closing the fifth line wins (3 rows + 2 columns)', () => {
    const filledMoves: PvpMoveRow[] = []
    let seq = 0
    const push = (figureId: number, cells: Cells) => {
      seq += 1
      filledMoves.push(move({ sequence_no: seq, side: 'B', figure_id: figureId, notation: notationFor(figureId, cells) }))
    }
    // Rows A, B, C (10, 9, 8) fully filled.
    for (const r of [10, 9, 8]) {
      push(5, [[r, 0], [r, 1], [r, 2], [r, 3], [r, 4]])
      push(5, [[r, 5], [r, 6], [r, 7], [r, 8], [r, 9]])
      push(5, [[r, 10], [r, 11], [r, 12], [r, 13], [r, 14]])
    }
    // Staircase up to column 14 (steps ≤3): col 10 → 5, col 11 → 7, col 12 → 9,
    // col 13 → 10, col 14 → 11. Column 14 is closed; column 13 lacks only K13.
    push(2, [[6, 10], [7, 10]])
    push(4, [[4, 11], [5, 11], [6, 11], [7, 11]])
    push(4, [[2, 12], [3, 12], [4, 12], [5, 12]])
    push(2, [[6, 12], [7, 12]])
    push(4, [[1, 13], [2, 13], [3, 13], [4, 13]])
    push(3, [[5, 13], [6, 13], [7, 13]])
    push(4, [[0, 14], [1, 14], [2, 14], [3, 14]])
    push(4, [[4, 14], [5, 14], [6, 14], [7, 14]])

    const board = buildBoard(filledMoves, 'B', 11)
    expect(board.closedRows).toEqual([8, 9, 10])
    expect(board.closedCols).toEqual([14])
    expect(board.score).toBe(4)

    const game = newGame({ turn_side: 'B', pending_side: 'B', pending_figure_id: 1 })
    const placed = planPlacement(game, filledMoves, 'B', '01K13')
    expect(placed.ok).toBe(true)
    if (!placed.ok || placed.kind !== 'placed') return
    expect(placed.move.status).toBe('valid')
    expect(placed.patch).toMatchObject({
      status: 'finished', winner_side: 'B', winner_reason: 'five_lines', score_a: 0, score_b: 5,
    })
  })

  it('cargo exhausted with equal scores ends in a draw', () => {
    // Side A has all 27 figure ids requested; side B has 26 + pending F01.
    const moves: PvpMoveRow[] = []
    let seq = 0
    for (let id = 1; id <= 27; id += 1) {
      seq += 1
      moves.push(move({ sequence_no: seq, side: 'A', figure_id: id, notation: '' }))
    }
    for (let id = 2; id <= 27; id += 1) {
      seq += 1
      moves.push(move({ sequence_no: seq, side: 'B', figure_id: id, notation: '' }))
    }
    const game = newGame({ turn_side: 'B', pending_side: 'B', pending_figure_id: 1 })
    const state = deriveState(game, moves)
    expect(state.available.A).toEqual([])
    expect(state.available.B).toEqual([]) // pending F01 counts as requested
    expect(state.pending).toMatchObject({ side: 'B', figureId: 1 })

    const placed = planPlacement(game, moves, 'B', '01A0')
    expect(placed.ok).toBe(true)
    if (!placed.ok || placed.kind !== 'placed') return
    expect(placed.patch).toMatchObject({
      status: 'finished', winner_side: 'draw', winner_reason: 'draw', score_a: 0, score_b: 0,
    })
  })

  it('pass ends the game: the placer keeps their score, the opponent gets 5', () => {
    const game = newGame({ turn_side: 'B', pending_side: 'B', pending_figure_id: 2 })
    expect(planPass(game, [], 'A')).toMatchObject({ ok: false, error: 'Not your turn' })
    const passed = planPass(game, [], 'B')
    expect(passed.ok).toBe(true)
    if (!passed.ok) return
    expect(passed.patch).toMatchObject({
      status: 'finished', winner_side: 'A', winner_reason: 'pass', score_a: 5, score_b: 0,
      turn_side: null, pending_side: null, pending_figure_id: null,
    })
  })

  it('waiting and finished games accept no actions', () => {
    const waiting = newGame({ status: 'waiting', turn_side: null })
    expect(deriveState(waiting, []).stage).toBe('waiting')
    expect(planOrder(waiting, [], 'A', 1)).toMatchObject({ ok: false, error: 'Game is not active' })
    const finished = newGame({ status: 'finished', winner_side: 'A', winner_reason: 'pass', score_a: 5 })
    const state = deriveState(finished, [])
    expect(state.stage).toBe('finished')
    expect(state.turn).toBeNull()
    expect(state.result).toEqual({ winner: 'A', reason: 'pass' })
    expect(state.scores).toEqual({ A: 5, B: 0 })
  })
})

// ── full two-player game ──────────────────────────────────────────────────────

describe('tg-pvp full game simulation', () => {
  it('plays an uninterrupted order → place → order game to a legal finish', () => {
    let game = newGame()
    const moves: PvpMoveRow[] = []
    let orders = 0
    let placements = 0

    for (let tick = 0; tick < 250 && game.status !== 'finished'; tick += 1) {
      const state = deriveState(game, moves)
      const actor = state.turn
      expect(actor).not.toBeNull()
      if (!actor) break

      if (state.stage === 'order') {
        const opponent = actor === 'A' ? 'B' : 'A'
        const figureId = state.available[opponent].find((id) => id !== game.last_given_figure_id)
        expect(figureId, `no requestable figure left in ${opponent}'s pool`).toBeDefined()
        if (figureId === undefined) break
        const order = planOrder(game, moves, actor, figureId)
        expect(order.ok).toBe(true)
        if (!order.ok) break
        orders += 1
        game = newGame(order.patch)
        continue
      }

      expect(state.stage).toBe('place')
      const figureId = state.pending?.figureId
      expect(figureId).toBeDefined()
      if (!state.pending || figureId === undefined) break
      const fig = FIGURES.find((f) => f.id === figureId)
      expect(fig).toBeDefined()
      if (!fig) break
      const filled = new Set(state.boards[actor].filled)
      const opponent = actor === 'A' ? 'B' : 'A'
      const store = (candidate: Extract<ReturnType<typeof planPlacement>, { ok: true }>['move'], id: string) => {
        moves.push({
          id,
          sequence_no: candidate.sequence_no,
          side: candidate.side,
          requested_by_side: candidate.requested_by_side,
          figure_id: candidate.figure_id,
          orientation: candidate.orientation,
          notation: candidate.notation,
          overhang_ratio: candidate.overhang_ratio,
          status: candidate.status,
          closed_rows: [...candidate.closed_rows],
        })
      }

      // Prefer a clean load; a full board may leave only a fair-play or exit-sealing spot.
      const clean = enumeratePlacements(fig, filled, state.rows)
      const honest = clean.length > 0 ? clean : enumerateAllLegal(fig, filled, state.rows)
      let handled = false
      for (const cells of honest) {
        const candidate = planPlacement(game, moves, actor, notationFor(figureId, cells))
        if (!candidate.ok) continue
        if (candidate.kind === 'placed') {
          placements += 1
          store(candidate.move, `sim-${moves.length + 1}`)
          game = newGame(candidate.patch)
          handled = true
          break
        }
        // Overhang: the opponent approves, then the load lands like a clean one.
        const fpId = `sim-fp-${moves.length + 1}`
        const pendingMove: PvpMoveRow = {
          ...candidate.move,
          id: fpId,
          status: 'pending_fair_play',
          closed_rows: [...candidate.move.closed_rows],
        }
        const fpGame = newGame({
          ...candidate.patch,
          pending_side: actor,
          pending_figure_id: figureId,
          pending_fair_play_move_id: fpId,
          last_given_figure_id: game.last_given_figure_id ?? figureId,
        })
        const verdict = planFairPlay(fpGame, [...moves, pendingMove], opponent, 'approve')
        expect(verdict.ok).toBe(true)
        if (!verdict.ok) break
        placements += 1
        moves.push({ ...pendingMove, status: verdict.moveStatus })
        game = newGame(verdict.patch)
        handled = true
        break
      }
      if (handled) continue

      // No honest placement at all — 44e allows the placer to concede by passing.
      const pass = planPass(game, moves, actor)
      expect(pass.ok).toBe(true)
      if (!pass.ok) break
      game = newGame(pass.patch)
    }

    expect(game.status).toBe('finished')
    expect(['five_lines', 'sealed_exit', 'cargo', 'draw', 'pass']).toContain(game.winner_reason)
    expect(orders).toBeGreaterThan(5)
    expect(placements).toBeGreaterThan(5)
    // Every accepted load belongs to exactly one side; no duplicate sequence numbers.
    expect(new Set(moves.map((m) => m.sequence_no)).size).toBe(moves.length)
    const finishedState = deriveState(game, moves)
    expect(finishedState.stage).toBe('finished')
    expect(finishedState.scores.A + finishedState.scores.B).toBeLessThanOrEqual(10)
  })
})
