// ── Карточки бота картинками: контейнеры, входящий груз, панель figure ───────
// Рисуем самостоятельно без canvas/sharp: один PNG-кодер работает и в Node, и в
// Deno. Стиль приближен к web view: тёмный фон, сетка, синий контур установлен-
// ного груза, бирюзовый контур входящего груза, красная точка 1 (левая).

import { COLS, ROW_LABELS, type Cells, type FigureDef } from '../src/engine/rules.ts'
import type { CardSession } from './moveCard.ts'
import { encodePng } from './png.ts'

type Color = readonly [number, number, number, number]

const C = {
  bg: [15, 22, 30, 255] as Color,
  panel: [19, 29, 38, 255] as Color,
  grid: [36, 59, 71, 255] as Color,
  blueFill: [27, 58, 89, 255] as Color,
  blue: [76, 127, 180, 255] as Color,
  cyan: [47, 168, 163, 255] as Color,
  cyanSoft: [31, 90, 91, 255] as Color,
  red: [229, 72, 107, 255] as Color,
  text: [167, 183, 198, 255] as Color,
  deck: [245, 247, 250, 255] as Color,
  dim: [57, 67, 79, 255] as Color,
  dimFill: [35, 47, 58, 255] as Color,
}

// 3×5 bitmap font: digits, A–K and the letters used in captions.
// Кириллица нужна только для подписи «Загрузки:» — глифы З/У/И/І берутся у
// ближайших латинских (см. GLYPH_ALIAS), отдельно нарисованы Г и двоеточие.
const FONT: Record<string, string[]> = {
  ' ': ['000', '000', '000', '000', '000'],
  ',': ['000', '000', '000', '010', '100'],
  ':': ['000', '010', '000', '010', '000'],
  '-': ['000', '000', '111', '000', '000'],
  Г: ['111', '100', '100', '100', '100'],
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  A: ['010', '101', '111', '101', '101'],
  B: ['110', '101', '110', '101', '110'],
  C: ['011', '100', '100', '100', '011'],
  D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'],
  F: ['111', '100', '110', '100', '100'],
  G: ['011', '100', '101', '101', '011'],
  H: ['101', '101', '111', '101', '101'],
  I: ['111', '010', '010', '010', '111'],
  J: ['001', '001', '001', '101', '010'],
  K: ['101', '101', '110', '101', '101'],
  L: ['100', '100', '100', '100', '111'],
  M: ['101', '111', '111', '101', '101'],
  N: ['101', '111', '111', '111', '101'],
  O: ['010', '101', '101', '101', '010'],
  P: ['110', '101', '110', '100', '100'],
  R: ['110', '101', '110', '101', '101'],
  S: ['011', '100', '010', '001', '110'],
  T: ['111', '010', '010', '010', '010'],
  U: ['101', '101', '101', '101', '111'],
  Y: ['101', '101', '010', '010', '010'],
}

/**
 * Кириллические буквы, у которых нет своего глифа: берётся ближайшая латинская
 * или цифра (З→3, У→Y, И→N, А→A, Р→P …). Нужно только для подписи «Загрузки:».
 */
const GLYPH_ALIAS: Record<string, string> = {
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T',
  З: '3', У: 'Y', И: 'N', І: 'I',
}

export class PixelCanvas {
  readonly data: Uint8Array

  constructor(
    readonly width: number,
    readonly height: number,
    background: Color = C.bg,
  ) {
    this.data = new Uint8Array(width * height * 4)
    this.rect(0, 0, width, height, background)
  }

  pixel(x: number, y: number, color: Color): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return
    const at = (y * this.width + x) * 4
    this.data[at] = color[0]
    this.data[at + 1] = color[1]
    this.data[at + 2] = color[2]
    this.data[at + 3] = color[3]
  }

  rect(x: number, y: number, w: number, h: number, color: Color): void {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) this.pixel(x + dx, y + dy, color)
  }

  frame(x: number, y: number, w: number, h: number, color: Color, thickness = 1): void {
    this.rect(x, y, w, thickness, color)
    this.rect(x, y + h - thickness, w, thickness, color)
    this.rect(x, y, thickness, h, color)
    this.rect(x + w - thickness, y, thickness, h, color)
  }

  disc(cx: number, cy: number, radius: number, color: Color): void {
    const r2 = radius * radius
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy <= r2) this.pixel(cx + dx, cy + dy, color)
      }
    }
  }

  text(x: number, y: number, value: string, color: Color, scale = 1): void {
    let cursor = x
    for (const char of value.toUpperCase()) {
      const glyph = FONT[GLYPH_ALIAS[char] ?? char] ?? FONT[' ']
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 3; col++) {
          if (glyph[row][col] === '1') this.rect(cursor + col * scale, y + row * scale, scale, scale, color)
        }
      }
      cursor += 4 * scale
    }
  }

  png(): Uint8Array {
    return encodePng(this.width, this.height, this.data)
  }
}

function figureBounds(fig: FigureDef): { minR: number; minC: number; height: number; width: number } {
  const rows = fig.cells.map(([r]) => r)
  const cols = fig.cells.map(([, c]) => c)
  const minR = Math.min(...rows)
  const minC = Math.min(...cols)
  return { minR, minC, height: Math.max(...rows) - minR + 1, width: Math.max(...cols) - minC + 1 }
}

/**
 * Клетка для подписи номера: ближайшая к геометрическому центру фигуры, но
 * только среди свободных от других обозначений (точки 1/2, вход A0). Если
 * свободных нет — берётся ближайшая к центру.
 */
export function pickLabelIndex(cells: Cells, blocked: ReadonlySet<number> = new Set()): number {
  if (cells.length === 0) return 0
  const rowsArr = cells.map(([r]) => r)
  const colsArr = cells.map(([, c]) => c)
  const cR = (Math.min(...rowsArr) + Math.max(...rowsArr)) / 2
  const cC = (Math.min(...colsArr) + Math.max(...colsArr)) / 2
  let best = 0
  let bestFree = -1
  let bestD = Infinity
  let bestFreeD = Infinity
  cells.forEach(([r, c], i) => {
    const d = (r - cR) ** 2 + (c - cC) ** 2
    if (!blocked.has(i) && d < bestFreeD) {
      bestFreeD = d
      bestFree = i
    }
    if (d < bestD) {
      bestD = d
      best = i
    }
  })
  return bestFree >= 0 ? bestFree : best
}

function glyphWidth(label: string, scale: number): number {
  return label.length * 4 * scale - scale
}

/** Номер фигуры по центру клетки; светлый на тёмной заливке, как в web. */
function drawCellNumber(
  canvas: PixelCanvas,
  label: string,
  cx: number,
  cy: number,
  cell: number,
  scale: number,
  color: Color,
): void {
  const w = glyphWidth(label, scale)
  const h = 5 * scale
  canvas.text(cx - Math.floor(w / 2), cy - Math.floor(h / 2), label, color, scale)
}

/**
 * Фигура рисуется ПОКЛЕТОЧНО: каждая клетка — отдельный квадрат с заливкой и
 * контуром и тёмным зазором между клетками. Это точный двойник web-версии
 * (ContainerGrid / FigurePreview), где фигура читается как сетка, а не как
 * один слитый силуэт. Номер фигуры — по центру клетки (как `pieces` в web).
 */
function drawFigure(
  canvas: PixelCanvas,
  fig: FigureDef,
  x: number,
  y: number,
  cell: number,
  outline: Color,
  fill: Color,
  options: { dim?: boolean; number?: boolean } = {},
): void {
  const { minR, minC } = figureBounds(fig)
  const gap = Math.max(1, Math.round(cell * 0.08))
  const weight = cell >= 18 ? 2 : 1
  const inner = cell - gap * 2
  const edge = options.dim ? C.dim : outline
  for (const [r, c] of fig.cells) {
    const px = x + (c - minC) * cell + gap
    const py = y + (r - minR) * cell + gap
    canvas.rect(px, py, inner, inner, fill)
    canvas.frame(px, py, inner, inner, edge, weight)
  }
  fig.dots.forEach((index, order) => {
    const at = fig.cells[index]
    if (!at) return
    const cx = x + (at[1] - minC) * cell + Math.floor(cell / 2)
    const cy = y + (at[0] - minR) * cell + Math.floor(cell / 2)
    const radius = Math.max(2, Math.floor(cell / 5))
    canvas.disc(cx, cy, radius, order === 0 ? C.red : options.dim ? C.dim : C.cyan)
  })
  if (options.number) {
    // Точки 1/2 — тоже обозначения: номер не должен их перекрывать.
    const idx = pickLabelIndex(fig.cells, new Set(fig.dots))
    const [lr, lc] = fig.cells[idx]
    drawCellNumber(
      canvas,
      String(fig.id),
      x + (lc - minC) * cell + Math.floor(cell / 2),
      y + (lr - minR) * cell + Math.floor(cell / 2),
      cell,
      cell >= 18 ? 2 : 1,
      C.deck,
    )
  }
}

/** Подпись списка загрузок: перед перечислением номеров — «Загрузки:». */
export const LOADS_LABEL: Record<CardSession['lang'], string> = {
  ru: 'ЗАГРУЗКИ:',
  be: 'ЗАГРУЗКІ:',
  en: 'LOADS:',
}

/**
 * Короткая запись груза: номера через запятую, без ведущих нулей (6, а не 06).
 * `prefix` («Загрузки:») ставится перед первым номером, перенос — по ширине.
 */
function buildListLines(
  pieces: { id: number; cells: Cells }[],
  maxChars: number,
  prefix = '',
): string[] {
  if (pieces.length === 0) return []
  const lines: string[] = []
  let current = prefix
  let firstOnLine = true
  for (const piece of pieces) {
    const part = String(piece.id)
    const next = `${current}${firstOnLine ? '' : ', '}${part}`
    if (!firstOnLine && next.length > maxChars) {
      lines.push(current)
      current = part
    } else {
      current = next
    }
    firstOnLine = false
  }
  if (current) lines.push(current)
  return lines
}

/**
 * Контейнер — двойник web ContainerGrid: поклеточная сетка, синие клетки
 * установленного груза, номер фигуры в клетке, пунктирная линия J/K у 11-го
 * ряда (K сверху), буквы рядов по центру строки. Под полем — «Загрузки:» и
 * краткий список загруженных фигур через запятую (порядок погрузки).
 */
function drawContainer(
  canvas: PixelCanvas,
  filled: Set<string>,
  pieces: { id: number; cells: Cells }[],
  rows: number,
  x: number,
  y: number,
  cell: number,
  loadsLabel: string,
): void {
  const gap = Math.max(1, Math.round(cell * 0.08))
  const weight = 2
  const inner = cell - gap * 2
  const labelScale = cell >= 24 ? 2 : 1
  const labelH = 5 * labelScale
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < COLS; c++) {
      canvas.frame(x + c * cell, y + r * cell, cell, cell, C.grid, 1)
    }
    // Буква ряда по центру строки (valign=center), K сверху, A внизу.
    canvas.text(x + COLS * cell + 5, y + r * cell + Math.floor((cell - labelH) / 2), ROW_LABELS[rows - 1 - r], C.text, labelScale)
  }
  for (let c = 0; c < COLS; c++) {
    const label = String(c)
    const w = glyphWidth(label, labelScale)
    canvas.text(x + c * cell + Math.floor((cell - w) / 2), y + rows * cell + 4, label, C.text, labelScale)
  }
  for (const key of filled) {
    const [r, c] = key.split(',').map(Number)
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= rows || c < 0 || c >= COLS) continue
    const px = x + c * cell + gap
    const py = y + r * cell + gap
    canvas.rect(px, py, inner, inner, C.blueFill)
    canvas.frame(px, py, inner, inner, C.blue, weight)
  }
  // J/K: 11-й ряд K отделён пунктиром — ровно как showJKSeparator в web.
  if (rows === 11) {
    const ly = y + cell
    const span = COLS * cell
    for (let dx = 0; dx < span; dx += 9) {
      canvas.rect(x + dx, ly - 1, Math.min(5, span - dx), 2, C.cyan)
    }
  }
  for (const piece of pieces) {
    // Вход A0 помечен рамкой и точкой — номер туда не ставим.
    const blocked = new Set<number>()
    piece.cells.forEach(([r, c], i) => {
      if (r === rows - 1 && c === 0) blocked.add(i)
    })
    const idx = pickLabelIndex(piece.cells, blocked)
    const [lr, lc] = piece.cells[idx]
    if (lc < 0 || lc >= COLS || lr < 0 || lr >= rows) continue
    drawCellNumber(
      canvas,
      String(piece.id),
      x + lc * cell + Math.floor(cell / 2),
      y + lr * cell + Math.floor(cell / 2),
      cell,
      cell >= 24 ? 2 : 1,
      C.deck,
    )
  }
  // Вход A0 — голубая рамка и точка.
  canvas.frame(x + gap, y + (rows - 1) * cell + gap, inner, inner, C.cyan, 2)
  canvas.disc(x + Math.floor(cell / 2), y + (rows - 1) * cell + Math.floor(cell / 2), Math.max(2, Math.floor(cell / 7)), C.cyan)

  // «Загрузки:» + краткий список номеров под контейнером (без ведущего нуля).
  const listScale = cell >= 24 ? 2 : 1
  const maxChars = Math.floor((COLS * cell - 4) / (4 * listScale))
  const lines = buildListLines(pieces, maxChars, loadsLabel)
  lines.forEach((line, i) => {
    canvas.text(x + 2, y + rows * cell + 24 + i * (6 * listScale), line, C.text, listScale)
  })
}

export interface CardImages {
  container: Uint8Array
  cargo: Uint8Array
  figures: Uint8Array
}

/** Три PNG в стиле web view: оба контейнера, входящий груз и панель figure. */
export function renderCardImages(session: CardSession, figures: FigureDef[]): CardImages {
  const rows = session.rows
  const cell = 30
  const boardW = COLS * cell
  const boardH = rows * cell
  const labelW = 22
  const gap = 36
  const margin = 14
  const headH = 22
  const footH = 62
  const container = new PixelCanvas(
    margin * 2 + (boardW + labelW) * 2 + gap,
    margin + headH + boardH + footH + margin,
  )
  const youX = margin
  const botX = youX + boardW + labelW + gap
  const gridY = margin + headH
  container.text(youX, margin, 'YOU', C.text, 2)
  container.text(botX, margin, 'BOT', C.text, 2)
  const loadsLabel = LOADS_LABEL[session.lang] ?? LOADS_LABEL.en
  drawContainer(container, session.you.filled, session.you.pieces ?? [], rows, youX, gridY, cell, loadsLabel)
  drawContainer(container, session.opp.filled, session.opp.pieces ?? [], rows, botX, gridY, cell, loadsLabel)

  const cargo = new PixelCanvas(380, 186)
  const fig = session.pendingForYou
  if (fig) {
    cargo.text(14, 12, `INCOMING ${fig.label}`, C.cyan, 2)
    cargo.rect(14, 40, 352, 118, C.panel)
    cargo.frame(14, 40, 352, 118, C.cyan, 2)
    const { width, height } = figureBounds(fig)
    // Поклеточно, с зазором и номером по центру — как FigurePreview в web.
    const drawCell = Math.max(16, Math.min(32, Math.floor(104 / Math.max(width, height))))
    drawFigure(
      cargo,
      fig,
      Math.floor((380 - width * drawCell) / 2),
      40 + Math.floor((118 - height * drawCell) / 2),
      drawCell,
      C.cyan,
      C.cyanSoft,
      { number: true },
    )
    cargo.text(14, 168, '1 RED  2 CYAN', C.text, 1)
  } else if (session.phase === 'you_order') {
    // Фаза заказа: место входящего груза занимает карточка-инструкция, чтобы
    // три PNG не переставлялись между ходами. Номер вводится текстом.
    cargo.text(14, 12, 'ORDER', C.cyan, 2)
    cargo.rect(14, 40, 352, 118, C.panel)
    cargo.frame(14, 40, 352, 118, C.cyan, 2)
    const range = '1 - 27'
    const scale = 4
    const w = glyphWidth(range, scale)
    cargo.text(Math.floor((380 - w) / 2), 40 + Math.floor((118 - 5 * scale) / 2), range, C.deck, scale)
    cargo.text(14, 168, 'TYPE THE NUMBER', C.text, 1)
  } else {
    cargo.text(14, 12, 'INCOMING CARGO', C.cyan, 2)
    cargo.rect(14, 40, 352, 118, C.panel)
    cargo.frame(14, 40, 352, 118, C.cyan, 2)
    cargo.text(170, 92, 'NONE', C.text, 2)
    cargo.text(14, 168, '1 RED  2 CYAN', C.text, 1)
  }

  // Панель показывает тот набор, из которого игрок делает следующий выбор:
  // при заказе — груз бота, при размещении — собственный оставшийся груз.
  const shown = session.phase === 'you_order' ? session.opp.available : session.you.available
  const availableFigures = figures.filter((figure) => shown.has(figure.id))
  const cols = 5
  const panelRows = Math.max(1, Math.ceil(availableFigures.length / cols))
  const panel = new PixelCanvas(cols * 74 + 20, 22 + panelRows * 64 + 10)
  panel.text(10, 4, 'AVAILABLE FIGURES', C.text, 1)
  if (availableFigures.length === 0) panel.text(10, 22, 'EMPTY', C.dim, 2)
  availableFigures.forEach((figure, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    const x = 10 + col * 74
    const y = 22 + row * 64
    panel.rect(x, y, 68, 58, C.panel)
    panel.frame(x, y, 68, 58, C.grid, 1)
    panel.text(x + 4, y + 4, figure.label, C.text, 1)
    const { width, height } = figureBounds(figure)
    const drawCell = 10
    drawFigure(
      panel,
      figure,
      x + Math.floor((68 - width * drawCell) / 2),
      y + 14 + Math.floor((40 - height * drawCell) / 2),
      drawCell,
      C.text,
      C.dim,
    )
  })

  return {
    container: container.png(),
    cargo: cargo.png(),
    figures: panel.png(),
  }
}
