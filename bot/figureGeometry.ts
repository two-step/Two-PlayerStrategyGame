// ── Figure geometry normalization (runtime-agnostic) ───────────────────────
// Shared by the Node long-polling bot and the Deno webhook Edge Function.
// The ONLY source of geometry is otgruzka_figures.json / its generated TS copy.

import type { Cells, FigureDef } from '../src/engine/rules.ts'

export interface FixtureFigure {
  id: number
  cells: [number, number][]
  reference_dots: [number, number][]
}

export interface Fixture {
  figures: FixtureFigure[]
}

/** Индекс клетки внутри cells, совпадающей с точкой (или -1). */
function indexOfCell(cells: Cells, point: [number, number]): number {
  return cells.findIndex(([r, c]) => r === point[0] && c === point[1])
}

/**
 * Нормализация одной фигуры: dots слева-направо, label F01…F27.
 * Предусловия: reference_dots — клетки самой фигуры. Постусловия:
 * dots[0] — левая точка; порядок cells не меняется.
 */
export function normalizeFigure(f: FixtureFigure): FigureDef {
  const sorted = [...f.reference_dots].sort((a, b) => a[1] - b[1])
  const dots = sorted.map((p) => indexOfCell(f.cells, p)).filter((i) => i >= 0)
  return {
    id: f.id,
    name: `F${String(f.id).padStart(2, '0')}`,
    label: `F${String(f.id).padStart(2, '0')}`,
    cells: f.cells,
    size: f.cells.length,
    dots,
  }
}

/** Extract all 27 figures from a fixture object, validating the count. */
export function figuresFromFixture(fixture: Fixture): FigureDef[] {
  const figures = fixture.figures.map(normalizeFigure)
  if (figures.length !== 27) {
    throw new Error(`Expected 27 figures, got ${figures.length} — check otgruzka_figures.json`)
  }
  return figures
}
