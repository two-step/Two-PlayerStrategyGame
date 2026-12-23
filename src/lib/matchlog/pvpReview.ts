// Convert a Telegram PvP move log into the canonical `puzzlestow-match-bundle`
// (two full MatchRecords: side A → self, side B → opponent). The site's Practice
// review loader (`parseReviewGameText` → `preparePracticeRecords` → fork)
// consumes this exact format, so both an intermediate prefix and the final log
// can be restored, reviewed, continued and have moves replaced.
//
// Pure and Deno-compatible: no DOM, explicit .ts extensions. Imported by the
// `tg-pvp` Edge Function for autosave + `review` action, and by unit tests.

import * as rules from '../../engine/rules.ts'
import { appendMove, createMatch } from './core.ts'
import { figureById } from './figures.ts'
import type { Cell, MatchRecord, MoveResult, MoveTiming } from './types.ts'

export interface PvpReviewMove {
  sequenceNo: number
  side: 'A' | 'B'
  figureId: number
  notation: string
  overhangRatio: number
  status: string
  createdAt?: string | null
}

export interface PvpReviewGameMeta {
  id: string
  startedAt?: string | null
  rows?: number
}

export interface ReviewBundle {
  format: 'puzzlestow-match-bundle'
  version: 1
  supported: true
  boardRows: 11
  self: MatchRecord
  opponent: MatchRecord
}

const ACCEPTED = new Set(['valid', 'sealed_exit_loss'])
const ISO_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(?:Z|[+-]\d{2}:\d{2})$/

/** Postgres `2026-12-22 19:41:32.44943+00` → `2026-12-22T19:41:32.449Z`. */
function isoStamp(raw: string | null | undefined): string | null {
  if (!raw) return null
  if (ISO_MS.test(raw)) return raw
  const normalized = raw.trim().replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00')
  const ms = Date.parse(normalized)
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null
}

function stampOf(move: PvpReviewMove, fallbackBase: number, index: number): string {
  return isoStamp(move.createdAt) ?? new Date(fallbackBase + (index + 1) * 1000).toISOString()
}

function buildSideRecord(
  meta: PvpReviewGameMeta,
  moves: readonly PvpReviewMove[],
  logSide: 'self' | 'opponent',
): MatchRecord {
  const rows = meta.rows ?? 11
  const startedAt = isoStamp(meta.startedAt) ?? new Date().toISOString()
  let record = createMatch({ mode: 'practice', id: meta.id, createdAt: startedAt })
  const fallbackBase = Date.parse(startedAt)
  let prevStamp = Date.parse(startedAt)
  const filled = new Set<string>()

  for (const move of moves) {
    const parsed = rules.parseNotation(move.notation, rows)
    if ('error' in parsed) throw new Error(`pvpReview: bad notation ${move.notation}: ${parsed.error}`)
    const points = parsed.points.map((p) => ({ r: p.r, c: p.c }))
    const dots: Cell[] = points.map((p) => [p.r, p.c])
    const figureDef = figureById(parsed.figureId)
    const placement = points.length > 1
      ? rules.computePlacementFromDots(figureDef as unknown as rules.FigureDef, points)
      : rules.computePlacementFromAnchor(figureDef as unknown as rules.FigureDef, 0, points[0])
    if (!placement) throw new Error(`pvpReview: no placement for ${move.notation}`)

    const deadBefore = rules.computeDeadCells(filled, rows).size
    const fairPlay = move.overhangRatio > 0.5
    const check = rules.checkPlacement(placement, filled, rows, fairPlay)
    if (!check.ok) throw new Error(`pvpReview: illegal move ${move.notation}: ${check.reason ?? 'rejected'}`)

    const after = new Set(filled)
    for (const [r, c] of placement) after.add(rules.cellKey(r, c))
    const deadAfter = rules.computeDeadCells(after, rows).size
    const result: MoveResult = {
      ok: true,
      reason: null,
      overhangPermille: Math.round((check.overhangRatio ?? 0) * 1000),
      fairPlay,
      newDead: deadAfter - deadBefore,
      sealsExit: Boolean(check.sealsExit),
    }

    const rawStamp = Date.parse(stampOf(move, fallbackBase, move.sequenceNo))
    const answeredMs = Number.isFinite(rawStamp) && rawStamp >= prevStamp ? rawStamp : prevStamp + 1000
    prevStamp = answeredMs
    const answeredAt = new Date(answeredMs).toISOString()
    const timing: MoveTiming = {
      requestedAt: answeredAt,
      answeredAt,
      responseMs: 0,
      qualification: false,
    }

    record = appendMove(record, {
      side: logSide,
      fig: parsed.figureId,
      notation: move.notation,
      dots,
      cells: placement.map(([r, c]) => [r, c] as Cell),
      result,
      timing,
    })
    for (const key of record.moves[record.moves.length - 1].snapshotAfter) filled.add(key)
  }
  return record
}

/** Build a canonical bundle from an intermediate or final PvP move log. */
export function buildPvpReviewBundle(meta: PvpReviewGameMeta, moves: readonly PvpReviewMove[]): ReviewBundle | null {
  const accepted = [...moves]
    .filter((m) => ACCEPTED.has(m.status))
    .sort((a, b) => a.sequenceNo - b.sequenceNo)
  if (accepted.length === 0) return null
  const aMoves = accepted.filter((m) => m.side === 'A')
  const bMoves = accepted.filter((m) => m.side === 'B')
  return {
    format: 'puzzlestow-match-bundle',
    version: 1,
    supported: true,
    boardRows: 11,
    self: buildSideRecord(meta, aMoves, 'self'),
    opponent: buildSideRecord(meta, bMoves, 'opponent'),
  }
}
