// ── Figure geometry normalization (runtime-agnostic) ───────────────────────
// Shared by the Node long-polling bot and the Deno webhook Edge Function.
// The ONLY source of geometry is otgruzka_figures.json / its generated TS copy.

import type { Cells, FigureDef } from '../src/engine/rules.ts'

export interface FixtureFigure {
  id: number
  cells: number[][]
  reference_dots: number[][]
}

export interface Fixture {
  figures: FixtureFigure[]
}

/** JSON gives plain number arrays; the engine requires exact [row, col] pairs. */
function cellPair(value: number[], label: string): [number, number] {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(Number.isInteger)) {
    throw new Error(`Invalid figure fixture: ${label} must be a [row, col] integer pair`)
  }
  return [value[0], value[1]]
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
  const cells = f.cells.map((cell, index) => cellPair(cell, `figure ${f.id} cell ${index}`))
  const referenceDots = f.reference_dots
    .map((point, index) => cellPair(point, `figure ${f.id} reference dot ${index}`))
    .sort((a, b) => a[1] - b[1])
  const dots = referenceDots.map((point) => indexOfCell(cells, point)).filter((index) => index >= 0)
  return {
    id: f.id,
    name: `F${String(f.id).padStart(2, '0')}`,
    label: `F${String(f.id).padStart(2, '0')}`,
    cells,
    size: cells.length,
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
