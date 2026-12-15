// Pure cell-overlay helpers for the Sandbox rule highlights (TO_DO 53 extraction).
// Precondition: `filled` keys are "row,col" with row A at the BOTTOM (canon 44a).
// Postcondition: each map holds only cells that exist in `filled`.
// Invariant: column count is 15, cols 0–14 left-to-right; no figure geometry is
// changed here — these are display overlays only, never rule verdicts.

/** Heights of each column measured from base row A, as a 15-entry array. */
function colHeights(filled: Set<string>, rows: number): number[] {
  const h = new Array(15).fill(0)
  filled.forEach(key => {
    const [r, c] = key.split(',').map(Number)
    h[c] = Math.max(h[c], rows - r)
  })
  return h
}

/** Merge overlay maps; later maps win on key collisions. */
export function mergeHighlights(...maps: Map<string, string>[]): Map<string, string> {
  const m = new Map<string, string>()
  maps.forEach(src => src.forEach((v, k) => m.set(k, v)))
  return m
}

/** Green for supported cells, red for cells with no support below. */
export function supportHL(filled: Set<string>, rows: number): Map<string, string> {
  const m = new Map<string, string>()
  filled.forEach(key => {
    const [r, c] = key.split(',').map(Number)
    if (r === rows - 1 || filled.has(`${r + 1},${c}`)) m.set(key, 'rgba(59,178,115,0.28)')
    else m.set(key, 'rgba(214,69,111,0.35)')
  })
  return m
}

/** Red on the lower column of a wall (height difference > 3). */
export function stepsHL(filled: Set<string>, rows: number): Map<string, string> {
  const m = new Map<string, string>()
  const h = colHeights(filled, rows)
  for (let c = 0; c < 14; c++) {
    if (Math.abs(h[c] - h[c + 1]) > 3) {
      const sc = h[c] < h[c + 1] ? c : c + 1
      const tr = rows - 1 - h[sc]
      if (tr >= 0) m.set(`${tr},${sc}`, 'rgba(214,69,111,0.45)')
      if (tr + 1 < rows) m.set(`${tr + 1},${sc}`, 'rgba(214,69,111,0.22)')
    }
  }
  return m
}

/** Amber on cells with an empty cell directly below. */
export function overhangHL(filled: Set<string>, rows: number): Map<string, string> {
  const m = new Map<string, string>()
  filled.forEach(key => {
    const [r, c] = key.split(',').map(Number)
    if (r < rows - 1 && !filled.has(`${r + 1},${c}`)) m.set(key, 'rgba(255,160,40,0.42)')
  })
  return m
}

/** Cyan shelf markers and red wall markers for the return path. */
export function returnPathHL(filled: Set<string>, rows: number): Map<string, string> {
  const m = new Map<string, string>()
  const h = colHeights(filled, rows)
  for (let c = 0; c < 15; c++) {
    if (h[c] > 0) {
      const tr = rows - 1 - h[c]
      if (tr >= 0) m.set(`${tr},${c}`, 'rgba(31,167,163,0.35)')
    }
  }
  for (let c = 0; c < 14; c++) {
    if (Math.abs(h[c] - h[c + 1]) > 3) {
      const sc = h[c] < h[c + 1] ? c : c + 1
      const tr = rows - 1 - h[sc]
      if (tr >= 0) m.set(`${tr},${sc}`, 'rgba(214,69,111,0.55)')
    }
  }
  return m
}
