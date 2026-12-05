import rawFigures from './figures.v1.json' with { type: 'json' }
import { sha256Label } from './canonical.ts'
import type { Cell, FigureDefinition } from './types.ts'

interface RawFigure {
  id: number
  cells: number[][]
  reference_dots: number[][]
}

const fixture = rawFigures as unknown as { figures: RawFigure[] }

function canonicalFigure(figure: RawFigure): FigureDefinition {
  const indexed = figure.cells.map((cell, index) => ({ cell: cell as Cell, index }))
  indexed.sort((a, b) => a.cell[0] - b.cell[0] || a.cell[1] - b.cell[1])
  const remapped = new Map(indexed.map((entry, index) => [entry.index, index]))
  const dots = figure.reference_dots
    .map(([r, c]) => figure.cells.findIndex((cell) => cell[0] === r && cell[1] === c))
    .map((index) => remapped.get(index) ?? 0)
    .sort((a, b) => indexed[a].cell[1] - indexed[b].cell[1] || indexed[a].cell[0] - indexed[b].cell[0])
  return { id: figure.id, cells: indexed.map((entry) => entry.cell), dots }
}

/** The 27 fixed figures in left-first dot canon, row-major cell order. */
export const FIGURES_V1: readonly FigureDefinition[] = fixture.figures
  .map(canonicalFigure)
  .sort((a, b) => a.id - b.id)

export const FIGURE_SET_ID = '27-fixed-v1' as const

export function figureById(id: number, figures: readonly FigureDefinition[] = FIGURES_V1): FigureDefinition {
  const found = figures.find((figure) => figure.id === id)
  if (!found) throw new Error(`matchlog: unknown figure id ${id}`)
  return found
}

/** SHA-256 of the canonical {id, cells, dots} projection — format v1 §7.2. */
export function figureSetHash(figures: readonly FigureDefinition[] = FIGURES_V1): string {
  const projection = figures
    .map((figure) => ({
      id: figure.id,
      cells: [...figure.cells].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
      dots: [...figure.dots],
    }))
    .sort((a, b) => a.id - b.id)
  return sha256Label(projection)
}
