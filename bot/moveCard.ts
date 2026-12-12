// ── Карточка хода: нативная rich-карточка вместо HTML-виджета ───────────────
// Bot API 10.4 после 13.11.2026 запретил sendWidget для обычных ботов даже в
// привате. Карточка хода остаётся игровой: оба контейнера, груз, текущая фигура
// с точками и нотация. Один message_id на партию, состояние правит только бот
// через editMessageText(rich_message). Ход по-прежнему принимается только
// строгой нотацией. Ориентация КАНОН: K сверху, A внизу, вход A0 слева внизу.

import { COLS, ROW_LABELS, type Cells, type FigureDef } from '../src/engine/rules.ts'
import { t, type Lang } from './i18n.ts'

export interface MoveCard {
  /** Rich-message поддерживает html / markdown / blocks; здесь только html. */
  rich_message: { html: string }
  fallback: string
}

export interface CardSession {
  lang: Lang
  rows: number
  you: { filled: Set<string>; available: Map<number, FigureDef>; score: number; pieces?: { id: number; cells: Cells }[] }
  opp: { filled: Set<string>; available: Map<number, FigureDef>; score: number; pieces?: { id: number; cells: Cells }[] }
  phase: 'you_order' | 'you_place' | 'you_fairplay' | 'over'
  pendingForYou: FigureDef | null
  pendingForBot: FigureDef | null
  pendingBotFairPlay: { ratio: number } | null
  winner: 'you' | 'opp' | 'draw' | null
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Схема фигуры с подписанными опорными точками: 1 = слева, 2 = вторая. */
export function renderFigureWithDots(fig: FigureDef): string {
  const rows = fig.cells.map(([r]) => r)
  const cols = fig.cells.map(([, c]) => c)
  const minR = Math.min(...rows)
  const minC = Math.min(...cols)
  const height = Math.max(...rows) - minR + 1
  const width = Math.max(...cols) - minC + 1
  const marks = new Map<string, string>()
  fig.dots.forEach((index, order) => {
    const at = fig.cells[index]
    if (at) marks.set(`${at[0] - minR},${at[1] - minC}`, String(order + 1))
  })
  const occupied = new Set(fig.cells.map(([r, c]) => `${r - minR},${c - minC}`))
  const lines: string[] = []
  for (let r = 0; r < height; r++) {
    let line = ''
    for (let c = 0; c < width; c++) {
      const key = `${r},${c}`
      line += marks.get(key) ?? (occupied.has(key) ? '■' : '·')
    }
    lines.push(line)
  }
  return lines.join('\n')
}

/**
 * Rich-таблица фигуры. Контур — жирный ■, точки 1/2 — жирным в своих клетках:
 * F19 читается как «··2 / ■■■ / 1·■», а не как набор мелких значков.
 */
export function renderFigureHtml(fig: FigureDef): string {
  const rows = fig.cells.map(([r]) => r)
  const cols = fig.cells.map(([, c]) => c)
  const minR = Math.min(...rows)
  const minC = Math.min(...cols)
  const height = Math.max(...rows) - minR + 1
  const width = Math.max(...cols) - minC + 1
  const marks = new Map<string, string>()
  fig.dots.forEach((index, order) => {
    const at = fig.cells[index]
    if (at) marks.set(`${at[0] - minR},${at[1] - minC}`, `<b>${order + 1}</b>`)
  })
  const occupied = new Set(fig.cells.map(([r, c]) => `${r - minR},${c - minC}`))
  const lines = ['<table bordered compact>']
  for (let r = 0; r < height; r++) {
    const cells: string[] = []
    for (let c = 0; c < width; c++) {
      const key = `${r},${c}`
      const mark = marks.get(key) ?? (occupied.has(key) ? '<b>■</b>' : '·')
      cells.push(`<td align="center">${mark}</td>`)
    }
    lines.push(`<tr>${cells.join('')}</tr>`)
  }
  lines.push('</table>')
  return lines.join('')
}

/** Текстовый дубль поля: подписи строк справа, номера 0–14 под контейнером. */
export function renderBoard(filled: Set<string>, rows: number): string {
  const header = Array.from({ length: COLS }, (_, c) => String(c).padStart(2, ' ')).join(' ')
  const lines: string[] = []
  for (let r = 0; r < rows; r++) {
    let line = ''
    for (let c = 0; c < COLS; c++) line += filled.has(`${r},${c}`) ? '■' : '·'
    line += ` ${ROW_LABELS[rows - 1 - r]}`
    lines.push(line)
  }
  lines.push(header)
  lines.push('A0 — вход слева внизу')
  return lines.join('\n')
}

/**
 * Rich-таблица контейнера: 15 колонок + подпись строки справа.
 * Строки идут K…A сверху вниз, поэтому A и A0 остаются внизу.
 * Нижняя строка начинается с 0 под первой колонкой; пустая ячейка — под
 * правой колонкой подписей, как в веб-версии.
 */
export function renderBoardHtml(filled: Set<string>, rows: number): string {
  const head: string[] = []
  for (let c = 0; c < COLS; c++) head.push(`<td align="center">${c}</td>`)
  head.push('<td></td>')
  const lines = ['<table bordered compact>']
  for (let r = 0; r < rows; r++) {
    const cells: string[] = []
    for (let c = 0; c < COLS; c++) {
      const isEntry = r === rows - 1 && c === 0
      const mark = filled.has(`${r},${c}`) ? '<b>■</b>' : isEntry ? '<b>◄</b>' : '·'
      cells.push(`<td align="center">${mark}</td>`)
    }
    cells.push(`<td align="center"><b>${ROW_LABELS[rows - 1 - r]}</b></td>`)
    lines.push(`<tr>${cells.join('')}</tr>`)
  }
  lines.push(`<tr>${head.join('')}</tr>`)
  lines.push('</table>')
  return lines.join('')
}

function phaseText(session: CardSession): string {
  if (session.phase === 'you_fairplay') {
    const pct = Math.round((session.pendingBotFairPlay?.ratio ?? 0) * 100)
    return t(session.lang, 'phaseYouFairPlay', { fig: session.pendingForBot?.label ?? '', pct })
  }
  if (session.phase === 'you_place') {
    return t(session.lang, 'phaseYouPlace', { fig: session.pendingForYou?.label ?? '' })
  }
  if (session.phase === 'you_order') return t(session.lang, 'phaseYouOrder')
  const result = session.winner === 'you'
    ? t(session.lang, 'resultYouWin')
    : session.winner === 'opp'
      ? t(session.lang, 'resultYouLose')
      : t(session.lang, 'resultDraw')
  return t(session.lang, 'gameEnd', {
    result,
    ys: session.you.score,
    os: session.opp.score,
    yRem: session.you.available.size,
    oRem: 27 - session.you.available.size,
  })
}

/**
 * Собрать карточку хода. Оба контейнера, HTML и текстовый дубль строятся из
 * одного состояния: старые клиенты и отказ sendRichMessage видят тот же ход.
 */
export function moveCard(session: CardSession, error: string | null = null): MoveCard {
  const lang = session.lang
  const board = renderBoard(session.you.filled, session.rows)
  const boardHtml = renderBoardHtml(session.you.filled, session.rows)
  const oppBoard = renderBoard(session.opp.filled, session.rows)
  const oppBoardHtml = renderBoardHtml(session.opp.filled, session.rows)
  const figure = session.pendingForYou
  const cargo = [...session.you.available.values()]
    .sort((a, b) => a.id - b.id)
    .map((f) => f.label)
    .join(' ')
  const shape = figure ? renderFigureWithDots(figure) : ''
  const head = t(lang, 'moveCardHead', {
    you: session.you.score,
    opp: session.opp.score,
    phase: phaseText(session),
  })
  const youLabel = t(lang, 'moveCardYou')
  const oppLabel = t(lang, 'moveCardOpp')
  const figureLine = figure
    ? t(lang, 'moveCardFigure', { fig: figure.label, size: figure.size })
    : t(lang, 'moveCardOrder')
  const notation = figure ? t(lang, 'moveCardNotation') : ''
  const cargoLine = t(lang, 'moveCardCargoLeft', { left: session.you.available.size })
  const hint = t(lang, 'moveCardHint')

  const html = [
    `<h3>${escapeHtml(head)}</h3>`,
    `<p><b>${escapeHtml(youLabel)}</b></p>`,
    boardHtml,
    `<p><b>${escapeHtml(oppLabel)}</b></p>`,
    oppBoardHtml,
    error ? `<p>${escapeHtml(error)}</p>` : '',
    figure ? `<p>${escapeHtml(figureLine)}</p>${renderFigureHtml(figure)}` : `<p>${escapeHtml(figureLine)}</p>`,
    notation ? `<p>${escapeHtml(notation)}</p>` : '',
    '<hr/>',
    `<p>${escapeHtml(cargoLine)}</p>`,
    `<p>${escapeHtml(cargo || '—')}</p>`,
    `<footer>${escapeHtml(hint)}</footer>`,
  ]
    .filter(Boolean)
    .join('')

  const fallback = [
    head,
    `${youLabel}\n${board}`,
    `${oppLabel}\n${oppBoard}`,
    error ?? '',
    figureLine,
    shape,
    notation,
    cargoLine,
    cargo || '—',
    hint,
  ]
    .filter(Boolean)
    .join('\n\n')

  return { rich_message: { html }, fallback }
}
