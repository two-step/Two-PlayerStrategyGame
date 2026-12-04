import { describe, expect, it } from 'vitest'
import {
  buildSnapshot,
  callerSide,
  canWriteGame,
  validateCreateGame,
  validateFairPlayResponse,
  validateFinishGame,
  validateSubmitMove,
  type GameRow,
  type SnapshotMove,
} from '../../supabase/functions/game-write/logic.ts'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const GAME = '33333333-3333-4333-8333-333333333333'
const CONFIRMATION = '44444444-4444-4444-8444-444444444444'

const game: GameRow = {
  id: GAME,
  status: 'active',
  player_a_id: A,
  player_b_id: B,
  mode: 'rated',
  container_rows: 11,
}

describe('game-write Edge Function — participation', () => {
  it('maps callers to their side and refuses outsiders', () => {
    expect(callerSide(game, A)).toBe('A')
    expect(callerSide(game, B)).toBe('B')
    expect(callerSide(game, CONFIRMATION)).toBeNull()
    expect(canWriteGame(game, A, false)).toBe(true)
    expect(canWriteGame(game, CONFIRMATION, false)).toBe(false)
    expect(canWriteGame(game, CONFIRMATION, true)).toBe(true)
  })
})

describe('game-write Edge Function — create_game', () => {
  it('requires player_a_id to be the caller unless the caller is an admin', () => {
    const base = { action: 'create_game', mode: 'rated', container_rows: 11, player_a_id: A, player_b_id: B }
    expect(validateCreateGame(base, A, false).ok).toBe(true)
    expect(validateCreateGame(base, B, false)).toMatchObject({ ok: false })
    expect(validateCreateGame(base, B, true).ok).toBe(true)
  })

  it('rejects a client-supplied state_snapshot', () => {
    expect(validateCreateGame({ action: 'create_game', mode: 'rated', container_rows: 11, player_a_id: A, state_snapshot: {} }, A, false))
      .toMatchObject({ ok: false, error: expect.stringContaining('state_snapshot') })
  })
})

describe('game-write Edge Function — submit_move', () => {
  const valid = {
    action: 'submit_move',
    game_id: GAME,
    sequence_no: 1,
    side: 'A',
    requested_by_side: 'A',
    figure_id: 1,
    orientation: 0,
    notation: '1A01',
    overhang_ratio: 0,
  }

  it('accepts the next sequence number for the caller side', () => {
    expect(validateSubmitMove(valid, game, A, false, 0).ok).toBe(true)
  })

  it('refuses gaps, wrong side and ordinary-client engine moves', () => {
    expect(validateSubmitMove({ ...valid, sequence_no: 2 }, game, A, false, 0)).toMatchObject({ ok: false })
    expect(validateSubmitMove({ ...valid, side: 'B' }, game, A, false, 0)).toMatchObject({ ok: false })
    expect(validateSubmitMove({ ...valid, side: 'B' }, { ...game, player_b_id: null }, A, false, 0)).toMatchObject({ ok: false })
    expect(validateSubmitMove({ ...valid }, { ...game, status: 'finished' }, A, false, 0)).toMatchObject({ ok: false })
  })

  it('refuses invalid figure geometry metadata and overhang', () => {
    expect(validateSubmitMove({ ...valid, figure_id: 28 }, game, A, false, 0)).toMatchObject({ ok: false })
    expect(validateSubmitMove({ ...valid, orientation: 45 }, game, A, false, 0)).toMatchObject({ ok: false })
    expect(validateSubmitMove({ ...valid, overhang_ratio: 1.5 }, game, A, false, 0)).toMatchObject({ ok: false })
  })
})

describe('game-write Edge Function — finish_game', () => {
  const valid = { action: 'finish_game', game_id: GAME, winner_side: 'B', score_a: 0, score_b: 5 }

  it('accepts a participant result and rejects invalid values', () => {
    expect(validateFinishGame(valid, game, A, false).ok).toBe(true)
    expect(validateFinishGame({ ...valid, winner_side: 'C' }, game, A, false)).toMatchObject({ ok: false })
    expect(validateFinishGame({ ...valid, score_a: -1 }, game, A, false)).toMatchObject({ ok: false })
    expect(validateFinishGame(valid, game, CONFIRMATION, false)).toMatchObject({ ok: false })
  })
})

describe('game-write Edge Function — respond_fair_play', () => {
  it('requires a participant or an admin with an explicit side', () => {
    const base = { action: 'respond_fair_play', confirmation_id: CONFIRMATION, decision: 'approve' }
    expect(validateFairPlayResponse(base, game, A, false).ok).toBe(true)
    expect(validateFairPlayResponse(base, game, CONFIRMATION, false)).toMatchObject({ ok: false })
    expect(validateFairPlayResponse({ ...base, side: 'B' }, game, CONFIRMATION, true)).toMatchObject({ ok: true, value: { side: 'B' } })
    expect(validateFairPlayResponse({ ...base, decision: 'maybe' }, game, A, false)).toMatchObject({ ok: false })
  })
})

describe('game-write Edge Function — derived snapshot', () => {
  it('never trusts a client snapshot and derives one from the move log', () => {
    const move: SnapshotMove = {
      sequence_no: 1,
      side: 'A',
      requested_by_side: 'A',
      figure_id: 1,
      orientation: 0,
      notation: '1A01',
      overhang_ratio: 0.125,
      status: 'valid',
      closed_rows: [0, 1],
    }
    const snapshot = buildSnapshot([move])
    expect(snapshot).toMatchObject({ version: 1, source: 'game-write', move_count: 1, last_sequence_no: 1 })
    expect(snapshot.moves).toEqual([move])
    expect(buildSnapshot([], '2026-12-04T00:00:00Z')).toEqual({
      version: 1,
      source: 'game-write',
      move_count: 0,
      last_sequence_no: 0,
      updated_at: '2026-12-04T00:00:00Z',
      moves: [],
    })
  })

  it('excludes pending and declined moves from the board snapshot', () => {
    const placed: SnapshotMove = {
      sequence_no: 1,
      side: 'A',
      requested_by_side: 'A',
      figure_id: 1,
      orientation: 0,
      notation: '1A01',
      overhang_ratio: 0,
      status: 'valid',
      closed_rows: [],
    }
    const pending: SnapshotMove = { ...placed, sequence_no: 2, figure_id: 2, status: 'pending_fair_play' }
    const declined: SnapshotMove = { ...placed, sequence_no: 3, figure_id: 3, status: 'rejected' }
    const snapshot = buildSnapshot([placed, pending, declined])
    expect(snapshot.move_count).toBe(1)
    expect(snapshot.last_sequence_no).toBe(1)
    expect(snapshot.moves).toEqual([placed])
  })
})
