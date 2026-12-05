// ── Текстовая отрисовка контейнера ───────────────────────────────────────────
// Назначение: показать контейнер монопространственным блоком прямо в чате
// (Mini App — пост-MVP по ревью v0.2; текст достаточен для MVP).
// Ориентация — КАНОН: строка A ВНИЗУ, K наверху (рендер сверху K → вниз A),
// вход — левый нижний угол A0. Никаких «улучшенных» ориентаций.

import { COLS, ROW_LABELS, cellKey, type FigureDef } from '../src/engine/rules.ts'

const FILLED = '▪'
const EMPTY = '·'

/**
 * Полный рендер: шапка колонок 0–9 (десятки опускаем — колонок ровно 15),
 * затем строки K…A. Предусловия: filled содержит ключи вида «r,c».
 * Постусловия: (rows + 2) строк моноширинного текста.
 */
export function renderContainer(filled: Set<string>, rows: number): string {
  const header = '   ' + Array.from({ length: COLS }, (_, c) => String(c % 10)).join('')
  const lines: string[] = [header]
  for (let r = 0; r < rows; r++) {
    const letter = ROW_LABELS[rows - 1 - r] // r=0 → K (верх), r=rows-1 → A (низ)
    let row = `${letter}  `
    for (let c = 0; c < COLS; c++) {
      row += filled.has(cellKey(r, c)) ? FILLED : EMPTY
    }
    lines.push(row)
  }
  lines.push('вход ▸ A0 (левый нижний угол)')
  return lines.join('\n')
}

/**
 * Панель груза игрока. С figures — только доступные фигуры с мини-схемой формы
 * (3 в ряд); без figures — старый список из 27 id с метками использованных.
 * Предусловия: usedIds — id уже размещённых фигур.
 */
export function renderCargoPanel(total: number, usedIds: Set<number>, figures?: readonly FigureDef[]): string {
  if (!figures) {
    const chunks: string[] = []
    for (let start = 1; start <= total; start += 9) {
      const chunk: string[] = []
      for (let id = start; id < start + 9 && id <= total; id++) {
        const mark = usedIds.has(id) ? '▪' : '·'
        chunk.push(`${String(id).padStart(2, '0')}${mark}`)
      }
      chunks.push(chunk.join(' '))
    }
    return chunks.join('\n')
  }

  const available = [...figures]
    .filter((fig) => fig.id >= 1 && fig.id <= total && !usedIds.has(fig.id))
    .sort((a, b) => a.id - b.id)
  if (available.length === 0) return '—'

  const rows: string[] = []
  for (let start = 0; start < available.length; start += 3) {
    const blocks = available.slice(start, start + 3).map(renderFigureShape)
    const height = Math.max(...blocks.map((block) => block.length))
    const widths = blocks.map((block) => Math.max(...block.map((line) => line.length)))
    const text: string[] = []
    for (let line = 0; line < height; line++) {
      text.push(blocks.map((block, index) => (block[line] ?? '').padEnd(widths[index])).join('  ').trimEnd())
    }
    rows.push(text.join('\n'))
  }
  return rows.join('\n\n')
}

/** Мини-схема одной фигуры: номер слева, ▪ — её клетки, · — пустые внутри bbox. */
export function renderFigureShape(fig: FigureDef): string[] {
  const rows = fig.cells.map(([r]) => r)
  const cols = fig.cells.map(([, c]) => c)
  const minR = Math.min(...rows)
  const minC = Math.min(...cols)
  const height = Math.max(...rows) - minR + 1
  const width = Math.max(...cols) - minC + 1
  const occupied = new Set(fig.cells.map(([r, c]) => `${r - minR},${c - minC}`))
  const lines: string[] = []
  for (let r = 0; r < height; r++) {
    let shape = ''
    for (let c = 0; c < width; c++) shape += occupied.has(`${r},${c}`) ? FILLED : EMPTY
    lines.push(`${r === 0 ? `${String(fig.id).padStart(2, '0')} ` : '   '}${shape}`)
  }
  return lines
}
