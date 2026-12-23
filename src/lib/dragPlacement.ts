// Dev/Test Drag&Drop placement helper (TO_DO 64). Drag&Drop is an optional,
// opt-in placement shortcut on the Dev/Test page only: it translates a dragged
// figure into the same dot-anchor selection the click-to-place flow uses, so
// notation, ghost validation, fair play, SUBMIT and logging stay canonical.
import { computePlacementFromAnchor, type Cells, type FigureDef } from '../engine/rules'
import type { BoardCell } from './boardLayout'

/** Drag result: translated figure cells plus canonical reference-dot anchors. */
export interface DragAnchorPlacement {
  cells: Cells
  points: BoardCell[]
}

/**
 * Purpose: translate a dragged figure (grab = red dot1) into board cells and dot anchors.
 * Preconditions: orientationIdx >= 0; target is the board cell under the pointer.
 * Postconditions: cells = computePlacementFromAnchor(figure, orientationIdx, target);
 * points holds the reference-dot cells in canonical order (dot1 first, dot2 for
 * two-dot figures, matching the click-order/notation canon).
 * Invariants: points are read from the same cells, so the click/notation pipeline
 * reproduces the dragged placement; no collision/fair-play verdict is decided here.
 */
export function placementFromDragAnchor(
  figure: FigureDef,
  orientationIdx: number,
  target: BoardCell,
): DragAnchorPlacement {
  const cells = computePlacementFromAnchor(figure, orientationIdx, target)
  const pointAt = (cellIndex: number): BoardCell => ({ r: cells[cellIndex][0], c: cells[cellIndex][1] })
  const [firstDot, secondDot] = figure.dots
  const points = secondDot != null
    ? [pointAt(firstDot ?? 0), pointAt(secondDot)]
    : [pointAt(firstDot ?? 0)]
  return { cells, points }
}
