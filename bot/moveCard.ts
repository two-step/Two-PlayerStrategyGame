// ── Карточка хода: нативная rich-карточка вместо HTML-виджета ───────────────
// Bot API 10.4 после 13.11.2026 запретил sendWidget для обычных ботов даже в
// привате. Карточка хода остаётся игровой: поле, груз, текущая фигура с точками
// и нотация. Один message_id на партию, состояние правит только бот через
// editMessageText(rich_message). Ход по-прежнему принимается только строгой
// нотацией; клик по виджету, если он когда-нибудь вернётся, идёт тем же путём.
// Ориентация КАНОН: K сверху, A внизу, вход A0 слева внизу.

import { COLS, ROW_LABELS, type FigureDef } from '../src/engine/rules.ts'
import { t, type Lang } from './i18n.ts'

export type MoveBlock =
  | { type: 'heading'; text: string; size: number }
  | { type: 'paragraph'; text: string }
  | { type: 'pre'; text: string }
  | { type: 'divider' }
  | { type: 'footer'; text: string }

export interface MoveCard {
  rich_message: { blocks: MoveBlock[] }
  fallback: string
}

interface CardSession {
  lang: Lang
  rows: number
  you: { filled: Set<string>; available: Map<number, FigureDef>; score: number }
  opp: { score: number }
  phase: 'you_order' | 'you_place' | 'you_fairplay' | 'over'
  pendingForYou: FigureDef | null
  pendingForBot: FigureDef | null
  pendingBotFairPlay: { ratio: number } | null
  winner: 'you' | 'opp' | 'draw' | null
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
      line += marks.get(key) ?? (occupied.has(key) ? '▪' : '·')
    }
    lines.push(line)
  }
  return lines.join('\n')
}

/** Поле 15×N: шапка 0–14, строки K…A, вход A0 внизу слева. */
export function renderBoard(filled: Set<string>, rows: number): string {
  const header = '   ' + Array.from({ length: COLS }, (_, c) => String(c % 10)).join('')
  const lines = [header]
  for (let r = 0; r < rows; r++) {
    const letter = ROW_LABELS[rows - 1 - r]
    let line = `${letter}  `
    for (let c = 0; c < COLS; c++) line += filled.has(`${r},${c}`) ? '▪' : '·'
    lines.push(line)
  }
  lines.push('вход ▸ A0 (левый нижний угол)')
  return lines.join('\n')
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
 * Собрать карточку хода. Rich-блоки и текстовый дубль строятся из одного
 * состояния: старые клиенты и отказ sendRichMessage видят тот же ход.
 */
export function moveCard(session: CardSession, error: string | null = null): MoveCard {
  const lang = session.lang
  const board = renderBoard(session.you.filled, session.rows)
  const figure = session.pendingForYou
  const cargo = [...session.you.available.values()]
    .sort((a, b) => a.id - b.id)
    .map((f) => f.label)
    .join(' ')
  const shape = figure ? renderFigureWithDots(figure) : ''
  const blocks: MoveBlock[] = [
    {
      type: 'heading',
      text: t(lang, 'moveCardHead', {
        you: session.you.score,
        opp: session.opp.score,
        phase: phaseText(session),
      }),
      size: 3,
    },
    { type: 'pre', text: board },
  ]

  if (error) blocks.push({ type: 'paragraph', text: error })
  if (figure) {
    blocks.push(
      { type: 'paragraph', text: t(lang, 'moveCardFigure', { fig: figure.label, size: figure.size }) },
      { type: 'pre', text: shape },
      { type: 'paragraph', text: t(lang, 'moveCardNotation') },
    )
  } else {
    blocks.push({ type: 'paragraph', text: t(lang, 'moveCardOrder') })
  }
  blocks.push(
    { type: 'divider' },
    { type: 'paragraph', text: t(lang, 'moveCardCargoLeft', { left: session.you.available.size }) },
    { type: 'pre', text: cargo || '—' },
    { type: 'footer', text: t(lang, 'moveCardHint') },
  )

  const fallback = [
    t(lang, 'statusLine', {
      ys: session.you.score,
      os: session.opp.score,
      phase: phaseText(session),
    }),
    error ?? '',
    board,
    figure ? t(lang, 'moveCardFigure', { fig: figure.label, size: figure.size }) : t(lang, 'moveCardOrder'),
    figure ? shape : '',
    figure ? t(lang, 'moveCardNotation') : '',
    t(lang, 'moveCardCargoLeft', { left: session.you.available.size }),
    cargo || '—',
    t(lang, 'moveCardHint'),
  ]
    .filter(Boolean)
    .join('\n\n')

  return { rich_message: { blocks }, fallback }
}
