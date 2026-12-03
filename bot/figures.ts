// ── Геометрия фигур для бота: otgruzka_figures.json → FigureDef[] ────────────
// Назначение: единственный источник геометрии — tests/fixtures/otgruzka_figures.json
// (каноническая копия otgruzka в репо). НИКАКОЙ регенерации клеток: читаем 1:1.
// Нормализуется ТОЛЬКО порядок точек (канон Сергея 2026-11-18/19): точка 1 =
// ЛЕВАЯ точка исходной фигуры; в fixture у 8 фигур (F09/F10/F12/F17/F19/F20/F22/F27)
// reference_dots перечислены [правая, левая] — сортируем по столбцу по возрастанию.
// Инвариант: dots — индексы ВНУТРЬ cells (как ждёт computePlacementFromAnchor/FromDots).

import { readFileSync } from 'node:fs'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Cells, FigureDef } from '../src/engine/rules.ts'

interface FixtureFigure {
  id: number
  cells: [number, number][]
  reference_dots: [number, number][]
}

interface Fixture {
  figures: FixtureFigure[]
}

/** Путь к канонической копии геометрии; ищем как regress-скрипты. */
export function figuresPath(): string {
  const candidates = [
    resolve('tests/fixtures/otgruzka_figures.json'),
    resolve('bot/tests/fixtures/otgruzka_figures.json'),
  ]
  const found = candidates.find((p) => existsSync(p))
  if (!found) throw new Error(`otgruzka_figures.json not found: tried ${candidates.join(', ')}`)
  return found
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

/**
 * Загрузка всех 27 фигур. Предусловия: процесс запущен из корня репо
 * (или fixture доступен по figuresPath()). Постусловия: ровно 27 фигур
 * с id 1…27; при расхождении — ошибка запуска (геометрия — святое).
 */
export function loadFigures(path?: string): FigureDef[] {
  const raw = JSON.parse(readFileSync(path ?? figuresPath(), 'utf8')) as Fixture
  const figures = raw.figures.map(normalizeFigure)
  if (figures.length !== 27) {
    throw new Error(`Expected 27 figures, got ${figures.length} — check otgruzka_figures.json`)
  }
  return figures
}
