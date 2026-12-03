// ── Разговорный парсер хода игрока ───────────────────────────────────────────
// Назначение: по концепту (§3, вариант 1) бот принимает СТРОГУЮ нотацию ИЛИ
// разговорную фразу, парся её в ту же нотацию. Кандидат — клетки, валидность
// решает ТОЛЬКО checkPlacement (server-authoritative принцип: бот не судья).
// Канон точек: точка 1 = ЛЕВАЯ точка фигуры (dots[0]), вращение вокруг неё;
// зеркальное прочтение никогда не подставляется.

import {
  COLS,
  computePlacementFromDots,
  parseNotation,
  rotateCW,
  letterToRow,
  type Cells,
  type FigureDef,
} from '../src/engine/rules.ts'

/** Кирилические омоглифы латинских рядовых букв A/B/C/E/H/K. */
const CYRILLIC_HOMOGLYPHS: Record<string, string> = {
  'А': 'A', 'В': 'B', 'С': 'C', 'Е': 'E', 'Н': 'H', 'К': 'K',
}

function normalizeInput(raw: string): string {
  return raw.replace(/[АВСЕНК]/g, (ch) => CYRILLIC_HOMOGLYPHS[ch] ?? ch)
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
  const placed = computePlacementFromDots(fig, parsed.points)
  return placed ? [placed] : []
}

/**
 * Разговорная форма: «10 в B2 поворот 90» / «10 B2» / «10B2».
 * Якорь — ТОЧКА 1 (левая). Поворот явно → только он; без поворота →
 * кандидаты по возрастанию 0/90/180/270 (выбор решит валидатор).
 */
function conversationalCandidates(raw: string, fig: FigureDef, rows: number): Cells[] {
  const s = normalizeInput(raw)
  const anchorMatch = s.match(/(\d{1,2})\s*(?:в|на|@)?\s*([A-K])\s*[.·,-]?\s*(\d{1,2})/i)
  if (!anchorMatch) return []
  if (parseInt(anchorMatch[1], 10) !== fig.id) return [] // не тот груз
  const target = parseCell(`${anchorMatch[2]}${anchorMatch[3]}`, rows)
  if (!target) return []
  const rotMatch = s.match(/(?:пов\S*|rot\S*|пав\S*)\s*(\d{1,3})/i)
  const indices = rotMatch ? [rotationIndex(parseInt(rotMatch[1], 10))] : [0, 1, 2, 3]
  return indices
    .filter((i) => i >= 0)
    .map((i) => anchorPlacement(fig, i, target))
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
 * Все кандидаты хода игрока в порядке приоритета.
 * Предусловия: raw — непустой текст. Постусловия: пустой массив = не разобрали;
 * выбор и валидация — только через checkPlacement наверху.
 */
export function parsePlacement(raw: string, fig: FigureDef, rows: number): Cells[] {
  const strict = strictCandidates(normalizeInput(raw), fig, rows)
  if (strict.length > 0) return strict
  return conversationalCandidates(raw, fig, rows)
}

