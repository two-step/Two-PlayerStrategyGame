// «Разборы» (Reviews): parsing a saved game (record or self+opponent bundle),
// building one chronological timeline, read-only replay frames, and truncating
// records to fork a game from a chosen move.
import { describe, expect, it } from 'vitest'
import * as rules from '../../src/engine/rules'
import {
  appendMove,
  buildReviewTimeline,
  createMatch,
  parseReviewGameText,
  pieceFromMove,
  preparePracticeRecords,
  prepareSandboxRecord,
  reviewCanContinue,
  reviewFrameState,
  serialize,
  slice,
  truncateRecord,
  verify,
} from '../../src/lib/matchlog'
import type { Cell, MatchRecord, Side } from '../../src/lib/matchlog'
import { FIGURES } from './helpers'

function iso(second: number): string {
  return new Date(Date.UTC(2026, 11, 4, 10, 0, second)).toISOString()
}

/** Append a legal move for `figId` on `filled` at the given clock second. */
function playMove(record: MatchRecord, side: Side, figId: number, second: number, filled: Set<string>): MatchRecord {
  const fig = FIGURES.find((f) => f.id === figId)!
  let lastError = ''
  for (const cells of rules.enumeratePlacements(fig, filled, 11)) {
    const dots = fig.dots.map((i) => [cells[i][0], cells[i][1]] as Cell)
    try {
      const next = appendMove(record, {
        side,
        fig: figId,
        dots,
        timing: { requestedAt: iso(second), answeredAt: iso(second + 1), responseMs: 1000, qualification: false },
      })
      next.moves[next.moves.length - 1].cells.forEach(([r, c]) => filled.add(`${r},${c}`))
      return next
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
  }
  throw new Error(`no legal placement for F${figId}: ${lastError}`)
}

function bundleOf(self: MatchRecord, opponent: MatchRecord) {
  return { format: 'puzzlestow-match-bundle', version: 1, supported: true, boardRows: 11, self, opponent }
}

/** self: F01@02, F03@04 · opponent: F02@03 — timeline order: self1, opp1, self2. */
function fixture() {
  const filledYou = new Set<string>()
  const filledOpp = new Set<string>()
  const self0 = createMatch({ mode: 'practice', createdAt: iso(0) })
  let self = self0
  let opponent = createMatch({ mode: 'practice', id: self0.id, createdAt: iso(0) })
  self = playMove(self, 'self', 1, 2, filledYou)
  opponent = playMove(opponent, 'opponent', 2, 3, filledOpp)
  self = playMove(self, 'self', 3, 4, filledYou)
  return { self, opponent, filledYou, filledOpp }
}

describe('review helpers', () => {
  it('parses a single record and a session bundle; rejects foreign JSON', () => {
    const { self, opponent } = fixture()
    const fromRecord = parseReviewGameText(serialize(self))
    expect(fromRecord.kind).toBe('record')
    const fromBundle = parseReviewGameText(JSON.stringify(bundleOf(self, opponent)))
    expect(fromBundle.kind).toBe('bundle')
    if (fromBundle.kind === 'bundle') {
      expect(fromBundle.self.moves).toHaveLength(2)
      expect(fromBundle.opponent.moves).toHaveLength(1)
    }
    expect(() => parseReviewGameText('{"hello":"world"}')).toThrow(/not a PuzzleStow game file/)
    expect(() => parseReviewGameText('not json')).toThrow(/not a PuzzleStow game file/)
    expect(() => parseReviewGameText(JSON.stringify({ format: 'puzzlestow-match-bundle', version: 2, self, opponent }))).toThrow(/unsupported bundle version/)
    expect(() => parseReviewGameText(JSON.stringify({ format: 'puzzlestow-match-bundle', version: 1, boardRows: 10, self, opponent }))).toThrow(/unsupported board size/)
  })

  it('interleaves both records by answeredAt and replays any prefix', () => {
    const { self, opponent } = fixture()
    const timeline = buildReviewTimeline(self, opponent)
    expect(timeline.map((m) => `${m.index}:${m.side}:F${m.fig}`)).toEqual(['1:self:F1', '2:opponent:F2', '3:self:F3'])

    const start = reviewFrameState(timeline, 0)
    expect(start.filledYou.size).toBe(0)
    expect(start.filledOpp.size).toBe(0)
    expect(start.requester).toBe('opp')

    const afterSelf1 = reviewFrameState(timeline, 1)
    expect(afterSelf1.filledYou).toEqual(new Set(self.moves[0].snapshotAfter))
    expect(afterSelf1.filledOpp.size).toBe(0)
    expect(afterSelf1.usedForYou).toEqual(new Set([1]))
    expect(afterSelf1.lastRequestToYou).toBe(1)
    expect(afterSelf1.lastRequestToOpp).toBeNull()
    expect(afterSelf1.requester).toBe('you')

    const afterOpp1 = reviewFrameState(timeline, 2)
    expect(afterOpp1.filledOpp).toEqual(new Set(opponent.moves[0].snapshotAfter))
    expect(afterOpp1.piecesOpp).toHaveLength(1)
    expect(afterOpp1.usedForOpp).toEqual(new Set([2]))
    expect(afterOpp1.lastRequestToOpp).toBe(2)
    expect(afterOpp1.requester).toBe('opp')

    const end = reviewFrameState(timeline, 3)
    expect(end.piecesYou.map((p) => p.id)).toEqual([1, 3])
    expect(end.usedForYou).toEqual(new Set([1, 3]))
    expect(end.filledYou).toEqual(new Set(self.moves[1].snapshotAfter))
    expect(end.requester).toBe('you')
  })

  it('maps dots onto the sorted stored cells in pieceFromMove', () => {
    const { self } = fixture()
    for (const move of self.moves) {
      const piece = pieceFromMove(move)
      expect(piece.cells).toEqual(move.cells)
      const dotted = piece.dotIdx.map((i) => piece.cells[i]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
      const dots = [...move.dots].sort((a, b) => a[0] - b[0] || a[1] - b[1])
      expect(dotted).toEqual(dots)
    }
  })

  it('sandbox review takes the self half of a bundle and rejects opponent moves', () => {
    const { self, opponent } = fixture()
    const fromBundle = prepareSandboxRecord(parseReviewGameText(JSON.stringify(bundleOf(self, opponent))))
    expect(fromBundle.moves.map((m) => m.fig)).toEqual([1, 3])
    expect(fromBundle.scope).toBe('full')
    expect(verify(fromBundle).ok).toBe(true)

    // A single own record is accepted as-is; its scoped `self` slice too.
    expect(prepareSandboxRecord(parseReviewGameText(serialize(self))).moves).toHaveLength(2)
    const selfSlice = slice(self, 'self')
    expect(prepareSandboxRecord({ kind: 'record', record: selfSlice }).moves).toHaveLength(2)

    // An opponent-side record must not be shown as the player's own moves.
    const oppRecord = createMatch({ mode: 'practice' })
    const oppFilled = new Set<string>()
    const withOpp = playMove(oppRecord, 'opponent', 1, 2, oppFilled)
    expect(() => prepareSandboxRecord({ kind: 'record', record: withOpp })).toThrow(/own moves only/)
    expect(() => prepareSandboxRecord({ kind: 'record', record: slice(withOpp, 'opponent') })).toThrow(/own moves/)
  })

  it('practice review takes both bundle records; a self-only record gets an empty opponent', () => {
    const { self, opponent } = fixture()
    const fromBundle = preparePracticeRecords(parseReviewGameText(JSON.stringify(bundleOf(self, opponent))))
    expect(fromBundle.self.moves).toHaveLength(2)
    expect(fromBundle.opponent.moves).toHaveLength(1)

    const solo = preparePracticeRecords({ kind: 'record', record: self })
    expect(solo.self.moves).toHaveLength(2)
    expect(solo.opponent.moves).toHaveLength(0)
    expect(solo.opponent.scope).toBe('full')

    expect(() => preparePracticeRecords({ kind: 'record', record: opponent })).toThrow(/own record or a session bundle/)
  })

  it('truncateRecord keeps a verified prefix that appendMove can continue', () => {
    const { self, opponent } = fixture()
    const forked = truncateRecord(self, 1)
    expect(forked.moves.map((m) => m.fig)).toEqual([1])
    expect(forked.moves[0].seq).toBe(1)
    expect(forked.scope).toBe('full')
    expect(verify(forked).ok).toBe(true)
    // The fork dropped F03, so it can be placed again on the restored board; seq continues at 2.
    const filled = new Set(forked.moves[0].snapshotAfter)
    const continued = playMove(forked, 'self', 3, 10, filled)
    expect(continued.moves.map((m) => `${m.seq}:F${m.fig}`)).toEqual(['1:F1', '2:F3'])
    expect(verify(continued).ok).toBe(true)

    // Truncating to the full length returns an equivalent record; to zero — an empty one.
    expect(truncateRecord(self, 2).moves).toHaveLength(2)
    expect(truncateRecord(self, 0).moves).toHaveLength(0)
    expect(truncateRecord(opponent, 1).moves).toHaveLength(1)
  })

  it('reviewCanContinue refuses an empty timeline and allows an unfinished game', () => {
    const { self, opponent } = fixture()
    const timeline = buildReviewTimeline(self, opponent)
    expect(reviewCanContinue([], 0, 11)).toBe(false)
    expect(reviewCanContinue(timeline, 0, 11)).toBe(true)
    expect(reviewCanContinue(timeline, 2, 11)).toBe(true)
    expect(reviewCanContinue(timeline, 3, 11)).toBe(true)
  })
})
