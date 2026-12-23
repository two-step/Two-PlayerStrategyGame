// Shared ContainerGrid geometry and pointer→cell mapping for Dev/Test Drag&Drop
// (TO_DO 64). Orientation canon: row 0 is the TOP row (K on 15×11), row
// rows-1 is row A at the bottom; columns 0–14 left-to-right; entry A0 bottom-left.
import { COLS } from '../engine/rules'

/** Container grid column count (matches engine COLS = 15). */
export const CONTAINER_COLS = COLS

/** Right-side row-label gutter inside the ContainerGrid SVG, px. */
export const CONTAINER_ROW_GUTTER = 26

/** Bottom column-label gutter inside the ContainerGrid SVG, px. */
export const CONTAINER_BOTTOM_GUTTER = 20

/** Zero-based container cell (row 0 = top row, row rows-1 = row A at the bottom). */
export interface BoardCell {
  r: number
  c: number
}

/** Viewport-space rectangle of the rendered board (DOMRect-compatible subset). */
export interface ClientRectLike {
  left: number
  top: number
  width: number
  height: number
}

/**
 * Purpose: pixel size of a ContainerGrid SVG for the given cell size and row count.
 * Preconditions: cellSize > 0, rows > 0.
 * Postconditions: width = 15*cellSize + row gutter, height = rows*cellSize + bottom gutter.
 * Invariants: mirrors ContainerGrid's own coordinate system exactly.
 */
export function containerGridSize(rows: number, cellSize: number): { width: number; height: number } {
  return {
    width: CONTAINER_COLS * cellSize + CONTAINER_ROW_GUTTER,
    height: rows * cellSize + CONTAINER_BOTTOM_GUTTER,
  }
}

/**
 * Purpose: map viewport pointer coordinates to a container cell for Drag&Drop.
 * Preconditions: rect is the rendered board SVG bounding box; cellSize > 0; rows > 0.
 * Postconditions: returns the cell under the pointer or null outside the 15×rows grid.
 * Invariants: compensates for CSS scaling via rect size / containerGridSize;
 * pointer positions over the label gutters return null.
 */
export function pointerToBoardCell(
  clientX: number,
  clientY: number,
  rect: ClientRectLike,
  cellSize: number,
  rows: number,
): BoardCell | null {
  const size = containerGridSize(rows, cellSize)
  const scaleX = rect.width > 0 ? rect.width / size.width : 1
  const scaleY = rect.height > 0 ? rect.height / size.height : 1
  const c = Math.floor((clientX - rect.left) / (cellSize * scaleX))
  const r = Math.floor((clientY - rect.top) / (cellSize * scaleY))
  if (r < 0 || r >= rows || c < 0 || c >= CONTAINER_COLS) return null
  return { r, c }
}
