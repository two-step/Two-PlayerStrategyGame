// ── Текстовая отрисовка контейнера ───────────────────────────────────────────
// Назначение: показать контейнер монопространственным блоком прямо в чате
// (Mini App — пост-MVP по ревью v0.2; текст достаточен для MVP).
// Ориентация — КАНОН: строка A ВНИЗУ, K наверху (рендер сверху K → вниз A),
// вход — левый нижний угол A0. Никаких «улучшенных» ориентаций.

import { COLS, ROW_LABELS, cellKey } from '../src/engine/rules.ts'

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
 * Панель груза игрока: 27 фигур, три блока по девять.
 * Состояния: · доступна, ▪ отдана и стоит в контейнере.
 * Предусловия: usedIds — id уже размещённых фигур. Постусловия: 27 id всегда.
 */
export function renderCargoPanel(total: number, usedIds: Set<number>): string {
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
