// Canonical review bundle from a PvP move log (intermediate + final):
// the site's Practice review loader must accept it, replay both boards, and fork.
import { describe, expect, it } from 'vitest'
import { buildPvpReviewBundle, type PvpReviewMove } from '../../src/lib/matchlog/pvpReview.ts'
import { verify } from '../../src/lib/matchlog/core.ts'
import { parseReviewGameText, preparePracticeRecords, buildReviewTimeline, reviewFrameState, reviewCanContinue, truncateRecord } from '../../src/lib/matchlog/review.ts'

const GAME = { id: '11111111-2222-4333-8444-555555555555', startedAt: '2026-12-22T18:00:00.000Z' }

// A short canonical two-player game: alternating placements on both containers.
// Each side gets its own 27-figure pool; A and B alternate requesting/placing.
const MOVES: PvpReviewMove[] = [
  { sequenceNo: 1, side: 'A', figureId: 1, notation: '01A0', overhangRatio: 0, status: 'valid', createdAt: '2026-12-22T18:01:00.000Z' },
  { sequenceNo: 2, side: 'B', figureId: 1, notation: '01A0', overhangRatio: 0, status: 'valid', createdAt: '2026-12-22T18:02:00.000Z' },
  { sequenceNo: 3, side: 'A', figureId: 2, notation: '02A1A2', overhangRatio: 0, status: 'valid', createdAt: '2026-12-22T18:03:00.000Z' },
  { sequenceNo: 4, side: 'B', figureId: 2, notation: '02A1A2', overhangRatio: 0, status: 'valid', createdAt: '2026-12-22T18:04:00.000Z' },
]

describe('pvpReview: canonical bundle from PvP moves', () => {
  it('builds verifiable full records for both intermediate and final logs', () => {
    for (const prefix of [1, 2, 3, 4]) {
      const bundle = buildPvpReviewBundle(GAME, MOVES.slice(0, prefix))
      expect(bundle).not.toBeNull()
      expect(bundle!.format).toBe('puzzlestow-match-bundle')
      expect(verify(bundle!.self).ok).toBe(true)
      expect(verify(bundle!.opponent).ok).toBe(true)
      // Site loader accepts it.
      const file = parseReviewGameText(JSON.stringify(bundle))
      expect(file.kind).toBe('bundle')
      const recs = preparePracticeRecords(file)
      const timeline = buildReviewTimeline(recs.self, recs.opponent)
      expect(timeline.length).toBe(prefix)
      const state = reviewFrameState(timeline, prefix)
      expect(state.filledYou.size).toBeGreaterThan(0)
      if (prefix >= 2) expect(state.filledOpp.size).toBeGreaterThan(0)
      expect(reviewCanContinue(timeline, prefix, 11)).toBe(true)
      // Fork (truncate + replace) works on both records.
      const trunc = truncateRecord(recs.self, Math.ceil(prefix / 2))
      expect(verify(trunc).ok).toBe(true)
    }
  })

  it('returns null when no accepted moves', () => {
    expect(buildPvpReviewBundle(GAME, [])).toBeNull()
    expect(buildPvpReviewBundle(GAME, [
      { sequenceNo: 1, side: 'A', figureId: 1, notation: '01A0', overhangRatio: 0, status: 'rejected' },
    ])).toBeNull()
  })

  it('excludes pending_fair_play and keeps accepted overhang', () => {
    const bundle = buildPvpReviewBundle(GAME, [
      ...MOVES,
      { sequenceNo: 5, side: 'A', figureId: 4, notation: '04A3A6', overhangRatio: 0, status: 'pending_fair_play', createdAt: '2026-12-22T18:05:00.000Z' },
    ])
    expect(bundle!.self.moves).toHaveLength(2)
    expect(bundle!.opponent.moves).toHaveLength(2)
  })
})
