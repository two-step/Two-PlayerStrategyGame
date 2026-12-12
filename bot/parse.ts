// ── Парсер хода игрока: только строгая нотация ───────────────────────────────
// Решение Сергея 2026-12-09: без виджетов и inline-клавиатуры бот принимает
// только `[id][точка1][точка2]` (для 01/16 — одна точка). Разговорный ввод
// «2 в B2 поворот 90» убран: без явной второй точки он молча брал поворот 0°.
// Кандидат — клетки, валидность решает ТОЛЬКО checkPlacement.
// Канон точек: точка 1 = ЛЕВАЯ точка фигуры (dots[0]), вращение вокруг неё;
// зеркальное прочтение никогда не подставляется.

import {
  COLS,
  computePlacementFromAnchor,
  computePlacementFromDots,
  formatNotation,
  parseNotation,
  rotateCW,
  letterToRow,
  type Cells,
  type FigureDef,
} from '../src/engine/rules.ts'

/** Кириллические омоглифы латинских рядовых букв A/B/C/E/H/K. */
const CYRILLIC_HOMOGLYPHS: Record<string, string> = {
  'А': 'A', 'В': 'B', 'С': 'C', 'Е': 'E', 'Н': 'H', 'К': 'K',
  'а': 'A', 'в': 'B', 'с': 'C', 'е': 'E', 'н': 'H', 'к': 'K',
}

function normalizeInput(raw: string): string {
  return raw.replace(/[АВСЕНКавсенк]/g, (ch) => CYRILLIC_HOMOGLYPHS[ch] ?? ch)
}

/** Клетка «B12» → {r,c}; null вне контейнера. */
export function parseCell(text: string, rows: number): { r: number; c: number } | null {
  const m = text.match(/^([A-K])\s*[.·,-]?\s*(\d{1,2})$/i)
  if (!m) return null
  const r = letterToRow(m[1], rows)
  const c = parseInt(m[2], 10)
  if (r < 0 || r >= rows || c < 0 || c >= COLS) return null
  return { r, c }
}

/**
 * Строгая нотация → кандидаты (обычно один; для одноточечных фигур с 2 точками
 * — null, т.к. недоопределена). Возвращает ВСЕ физически согласованные варианты
 * точек (канон: только прямое прочтение, без зеркала).
 */
function strictCandidates(raw: string, fig: FigureDef, rows: number): Cells[] {
  const parsed = parseNotation(raw, rows)
  if ('error' in parsed || parsed.figureId !== fig.id) return []
  // 01/16: одна точка, ориентация не нужна (обе фигуры симметричны).
  if (fig.dots.length === 1 && parsed.points.length === 1) {
    return [computePlacementFromAnchor(fig, 0, parsed.points[0])]
  }
  if (parsed.points.length < 2) return []
  const placed = computePlacementFromDots(fig, parsed.points)
  return placed ? [placed] : []
}

/**
 * Подсказка при опечатке в двуоточечной нотации: когда точки переставлены
 * целиком, поменяны местами только буквы рядов или только номера колонок.
 * Ничего не принимаем автоматически — возвращаем каноническую нотацию,
 * которую игрок может отправить следующим сообщением.
 */
export function suggestNotationFix(raw: string, fig: FigureDef, rows: number): string | null {
  const parsed = parseNotation(normalizeInput(raw).trim().toUpperCase(), rows)
  if ('error' in parsed || parsed.figureId !== fig.id || parsed.points.length !== 2) return null
  const [p1, p2] = parsed.points
  const variants: { r: number; c: number }[][] = [
    [p2, p1], // точки 1 и 2 поменяны местами
    [{ r: p2.r, c: p1.c }, { r: p1.r, c: p2.c }], // перепутаны буквы рядов
    [{ r: p1.r, c: p2.c }, { r: p2.r, c: p1.c }], // перепутаны колонки
  ]
  for (const points of variants) {
    if (points[0].r === p1.r && points[0].c === p1.c) continue
    const candidate = formatNotation(fig.id, points, rows)
    if (strictCandidates(candidate, fig, rows).length > 0) return candidate
  }
  return null
}

/** Индекс ориентации по градусам (0/90/180/270 → 0..3); -1 если не кратен 90. */
export function rotationIndex(degrees: number): number {
  if (degrees % 90 !== 0) return -1
  return ((degrees / 90) % 4 + 4) % 4
}

/**
 * Позиция фигуры: dot1 повёрнутой фигуры кладётся в target.
 * Предусловия: fig.dots непустой (канон фигур 1–27). Постусловия: размер
 * сохранён; клетки могут выйти за границы — валидирует checkPlacement.
 */
export function anchorPlacement(fig: FigureDef, orientationIdx: number, target: { r: number; c: number }): Cells {
  let cells: Cells = fig.cells
  for (let i = 0; i < orientationIdx; i++) cells = rotateCW(cells)
  const dotIdx = fig.dots[0] ?? 0
  const [dr, dc] = cells[dotIdx]
  return cells.map(([r, c]) => [r + target.r - dr, c + target.c - dc] as [number, number])
}

/**
 * Кандидаты хода игрока: только строгая нотация.
 * Пустой массив = записано не то, что нужно; валидность клеток решает
 * checkPlacement наверху. Второй точки нет только у фигур 01 и 16.
 */
export function parsePlacement(raw: string, fig: FigureDef, rows: number): Cells[] {
  return strictCandidates(normalizeInput(raw), fig, rows)
}

