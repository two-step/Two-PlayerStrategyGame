// game-write executes the project rules on the server and ignores client-derived fields.

import { describe, expect, it } from 'vitest'
import type { SnapshotMove, SubmitMoveValue } from '../../supabase/functions/game-write/logic.ts'
import { checkMoveAgainstLog } from '../../supabase/functions/game-write/rulesCheck.ts'

const move = (overrides: Partial<SubmitMoveValue> = {}): SubmitMoveValue => ({
  game_id: '00000000-0000-4000-8000-000000000001',
  sequence_no: 1,
  side: 'A',
  requested_by_side: 'B',
  figure_id: 2,
  orientation: 0,
  notation: '02A0A1',
  overhang_ratio: 0.99, // deliberately wrong — server must overwrite
  status: 'valid',
  closed_rows: [10], // deliberately wrong — server must overwrite
  duration_ms: 1000,
  ...overrides,
})

const logged = (m: SubmitMoveValue): SnapshotMove => ({
  sequence_no: m.sequence_no,
  side: m.side,
  requested_by_side: m.requested_by_side,
  figure_id: m.figure_id,
  orientation: m.orientation,
  notation: m.notation,
  overhang_ratio: m.overhang_ratio,
  status: m.status,
  closed_rows: m.closed_rows,
})

describe('game-write server-side rules', () => {
  it('recomputes overhang and closed rows instead of trusting the client', () => {
    const result = checkMoveAgainstLog([], move(), 11)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.overhang_ratio).toBe(0)
    expect(result.closed_rows).toEqual([])
    expect(result.cells).toEqual([[10, 0], [10, 1]])
  })

  it('accepts a single-dot figure', () => {
    const result = checkMoveAgainstLog([], move({ figure_id: 1, notation: '01A0' }), 11)
    expect(result.ok).toBe(true)
  })

  it('rejects a figure reused by the same side', () => {
    const first = move()
    const result = checkMoveAgainstLog([logged(first)], move({ sequence_no: 2 }), 11)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/already used/)
  })

  it('rebuilds the board and rejects an overlapping move', () => {
    const first = logged(move())
    const second = move({ sequence_no: 2, figure_id: 3, notation: '03A0A2' })
    const result = checkMoveAgainstLog([first], second, 11)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/occupied|overlap|rule/i)
  })

  it('rejects a notation that does not match the declared figure', () => {
    const result = checkMoveAgainstLog([], move({ figure_id: 2, notation: '03A0A1' }), 11)
    expect(result.ok).toBe(false)
  })

  it('decides fair-play status on the server, not from the client flag', () => {
    const result = checkMoveAgainstLog([], move({
      figure_id: 17,
      notation: '17A0C2',
      status: 'valid', // deliberately wrong — 67 % overhang needs two approvals
    }), 11)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.status).toBe('pending_fair_play')
    expect(result.overhang_ratio).toBeCloseTo(2 / 3, 3)
  })

  it('does not count a pending overhang as landed cargo', () => {
    const pending = logged(move({ figure_id: 17, notation: '17A0C2', status: 'pending_fair_play' }))
    const next = move({ sequence_no: 2, figure_id: 2, notation: '02A1A2' })
    const result = checkMoveAgainstLog([pending], next, 11)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.status).toBe('valid')
  })

  it('marks a clean move valid even if the client asked for pending', () => {
    const result = checkMoveAgainstLog([], move({ status: 'pending_fair_play' }), 11)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.status).toBe('valid')
  })
})
