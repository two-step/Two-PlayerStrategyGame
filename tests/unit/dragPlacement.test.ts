// Dev/Test Drag&Drop helpers (TO_DO 64): pointer→cell mapping and the drag-anchor
// round-trip through the canonical dot-order placement pipeline.
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { FIGURES } from './helpers'
import { getOrientations, computePlacementFromDots, checkPlacement } from '../../src/engine/rules'
import { containerGridSize, pointerToBoardCell } from '../../src/lib/boardLayout'
import { placementFromDragAnchor } from '../../src/lib/dragPlacement'

const rows = 11
const cellSize = 24

describe('pointerToBoardCell', () => {
  const rect = { left: 0, top: 0, ...containerGridSize(rows, cellSize) }

  it('maps cell centres in board coordinates (row 0 = top K, last row = bottom A)', () => {
    expect(pointerToBoardCell(12, 12, rect, cellSize, rows)).toEqual({ r: 0, c: 0 })
    expect(pointerToBoardCell(14 * cellSize + 12, 10 * cellSize + 12, rect, cellSize, rows)).toEqual({ r: 10, c: 14 })
  })

  it('returns null over the label gutters and outside the grid', () => {
    expect(pointerToBoardCell(15 * cellSize + 5, 12, rect, cellSize, rows)).toBeNull()
    expect(pointerToBoardCell(12, rows * cellSize + 5, rect, cellSize, rows)).toBeNull()
    expect(pointerToBoardCell(-1, 12, rect, cellSize, rows)).toBeNull()
  })

  it('compensates for CSS scaling and viewport offset', () => {
    const scaled = { left: 100, top: 50, width: rect.width * 2, height: rect.height * 2 }
    const x = 100 + (7 * cellSize + 12) * 2
    const y = 50 + (3 * cellSize + 12) * 2
    expect(pointerToBoardCell(x, y, scaled, cellSize, rows)).toEqual({ r: 3, c: 7 })
  })
})

describe('placementFromDragAnchor', () => {
  it('round-trips every figure orientation through computePlacementFromDots', () => {
    for (const fig of FIGURES) {
      const orientations = getOrientations(fig.cells)
      for (let o = 0; o < orientations.length; o++) {
        const target = { r: 6, c: 6 }
        const dragged = placementFromDragAnchor(fig, o, target)
        expect(dragged.cells.length).toBe(fig.cells.length)
        const anchorCell = dragged.cells[fig.dots[0]]
        expect({ r: anchorCell[0], c: anchorCell[1] }).toEqual(target)
        if (fig.dots.length >= 2) {
          const reconstructed = computePlacementFromDots(fig, dragged.points)
          expect(reconstructed).not.toBeNull()
          expect([...reconstructed!].sort().join('|')).toBe([...dragged.cells].sort().join('|'))
        }
      }
    }
  })

  it('finds a legal drop target on an empty board and passes checkPlacement', () => {
    const fig = FIGURES.find((f) => f.id === 7)!
    const dragged = placementFromDragAnchor(fig, 0, { r: rows - 2, c: 0 })
    expect(checkPlacement(dragged.cells, new Set(), rows).ok).toBe(true)
  })
})
