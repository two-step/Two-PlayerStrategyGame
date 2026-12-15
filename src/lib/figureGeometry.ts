import { type Cells } from './figures'

// ── Utilities ─────────────────────────────────────────────────────────────────
function rotateCW(cells: Cells): Cells {
  if (!cells.length) return cells
  const maxRow = Math.max(...cells.map(([r]) => r))
  const rotated: Cells = cells.map(([r, c]) => [c, maxRow - r])
  const minRow = Math.min(...rotated.map(([r]) => r))
  const minCol = Math.min(...rotated.map(([, c]) => c))
  return rotated.map(([r, c]) => [r - minRow, c - minCol])
}

/** Shared getOrientations used by the extracted pages. */
export function getOrientations(cells: Cells): Cells[] {
  const seen = new Set<string>()
  const results: Cells[] = []
  let cur = cells
  for (let i = 0; i < 4; i++) {
    const key = [...cur].map(([r, c]) => `${r},${c}`).sort().join('|')
    if (!seen.has(key)) { seen.add(key); results.push(cur) }
    cur = rotateCW(cur)
  }
  return results
}

// Pick a cell index to carry a figure's number label: prefer a cell that is NOT
// a reference dot, closest to the shape's bounding-box center (so the number
// sits in open space); fall back to the geometric center cell (may coincide
// with a dot/fill) when every cell is a dot. Shared by FigurePreview (isolated
// catalog/preview cards) and ContainerGrid (pieces placed on the board).
/** Shared pickLabelCellIdx used by the extracted pages. */
export function pickLabelCellIdx(cells: Cells, dotIdx: number[]): number {
  const dotSet = new Set(dotIdx)
  const rowsArr = cells.map(([r]) => r), colsArr = cells.map(([, c]) => c)
  const cR = (Math.min(...rowsArr) + Math.max(...rowsArr)) / 2
  const cC = (Math.min(...colsArr) + Math.max(...colsArr)) / 2
  const pool = cells.map((_, i) => i).filter(i => !dotSet.has(i))
  const candidates = pool.length ? pool : cells.map((_, i) => i)
  return candidates.reduce((best, i) => {
    const d = (cells[i][0] - cR) ** 2 + (cells[i][1] - cC) ** 2
    const bd = (cells[best][0] - cR) ** 2 + (cells[best][1] - cC) ** 2
    return d < bd ? i : best
  }, candidates[0])
}
