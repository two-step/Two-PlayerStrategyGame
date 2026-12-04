// Server-side move legality for game-write.
//
// The same executable rules module as the site/bot (src/engine/rules.ts) runs
// here on the server. The client's overhang_ratio / closed_rows are never
// trusted: both are recomputed from the move log and overwritten. This is a
// deliberate boundary — game-write does not invent rules, it executes the
// project's existing rules code with server authority.

import {
  cellKey,
  checkPlacement,
  closedRows,
  computePlacementFromAnchor,
  computePlacementFromDots,
  parseNotation,
  type Cells,
} from '../../../src/engine/rules.ts'
import { FIGURE_FIXTURE } from '../../../bot/figures.fixture.ts'
import { figuresFromFixture } from '../../../bot/figureGeometry.ts'
import type { MoveStatus, SnapshotMove, SubmitMoveValue } from './logic.ts'

const FIGURES = figuresFromFixture(FIGURE_FIXTURE)
const BY_ID = new Map(FIGURES.map((f) => [f.id, f]))

export type RulesCheck =
  | { ok: true; status: MoveStatus; overhang_ratio: number; closed_rows: number[]; cells: Cells }
  | { ok: false; error: string }

function cellsFromNotation(notation: string, figureId: number, rows: number): Cells | null {
  const parsed = parseNotation(notation, rows)
  if ('error' in parsed || parsed.figureId !== figureId) return null
  const fig = BY_ID.get(figureId)
  if (!fig) return null
  if (parsed.points.length === 1) {
    // F01/F16 are symmetric single-dot figures; orientation is irrelevant.
    return computePlacementFromAnchor(fig, 0, parsed.points[0])
  }
  return computePlacementFromDots(fig, parsed.points)
}

/** Rebuild one side's board from its already accepted moves. */
function boardFromMoves(moves: readonly SnapshotMove[], side: string, rows: number): { filled: Set<string>; error?: string } {
  const filled = new Set<string>()
  for (const m of moves) {
    if (m.side !== side) continue
    // Only landed loads are material. A pending overhang is not cargo until
    // both sides approve; a declined move never lands. sealed_exit_loss DID
    // land and still belongs to the board.
    if (m.status !== 'valid' && m.status !== 'sealed_exit_loss') continue
    const cells = cellsFromNotation(m.notation, m.figure_id, rows)
    if (!cells) return { filled, error: `Previous move ${m.sequence_no} has an unreadable notation` }
    for (const [r, c] of cells) filled.add(cellKey(r, c))
  }
  return { filled }
}

/**
 * Validate a new move against the authoritative board rebuilt from the log.
 * On success the returned overhang and closed rows REPLACE client values.
 */
export function checkMoveAgainstLog(
  moves: readonly SnapshotMove[],
  move: SubmitMoveValue,
  rows: number,
): RulesCheck {
  if (moves.some((m) => m.side === move.side && m.figure_id === move.figure_id)) {
    return { ok: false, error: 'This figure was already used by this side' }
  }
  const cells = cellsFromNotation(move.notation, move.figure_id, rows)
  if (!cells) return { ok: false, error: 'Notation does not match the figure' }

  const { filled, error } = boardFromMoves(moves, move.side, rows)
  if (error) return { ok: false, error }

  const check = checkPlacement(cells, filled, rows)
  // The client's status is advisory only: the server decides whether this is a
  // normal load or an overhang awaiting two-sided confirmation.
  const status: MoveStatus = check.needsFairPlay ? 'pending_fair_play' : 'valid'
  if (!check.needsFairPlay && !check.ok) {
    return { ok: false, error: check.reason ?? 'Illegal placement' }
  }

  const next = new Set(filled)
  for (const [r, c] of cells) next.add(cellKey(r, c))
  return {
    ok: true,
    status,
    overhang_ratio: check.overhangRatio ?? 0,
    closed_rows: [...closedRows(next, rows)],
    cells,
  }
}
