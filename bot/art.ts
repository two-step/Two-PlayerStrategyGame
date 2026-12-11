// ── Карточки бота картинками: контейнеры, входящий груз, панель figure ───────
// Рисуем самостоятельно без canvas/sharp: один PNG-кодер работает и в Node, и в
// Deno. Стиль приближен к web view: тёмный фон, сетка, синий контур установлен-
// ного груза, бирюзовый контур входящего груза, красная точка 1 (левая).

import { COLS, ROW_LABELS, type FigureDef } from '../src/engine/rules.ts'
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
  dim: [57, 67, 79, 255] as Color,
  dimFill: [35, 47, 58, 255] as Color,
}

// 3×5 bitmap font: digits, A–K and the letters used in captions.
const FONT: Record<string, string[]> = {
  ' ': ['000', '000', '000', '000', '000'],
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
      const glyph = FONT[char] ?? FONT[' ']
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 3; col++) {
          if (glyph[row][col] === '1') this.rect(cursor + col * scale, y + row * scale, scale, scale, color)
        }
      }
      cursor += 4 * scale
    }
  }

  png(): Promise<Uint8Array> {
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
 * Фигура заливается сплошным цветом, а жирный контур идёт ТОЛЬКО по внешнему
 * периметру — внутри фигуры сетки нет. Это точно так же читается и в контейнере,
 * и в карточке выбранного груза, и в панели доступных figure.
 */
function drawFigure(
  canvas: PixelCanvas,
  fig: FigureDef,
  x: number,
  y: number,
  cell: number,
  outline: Color,
  fill: Color,
  dim = false,
): void {
  const { minR, minC } = figureBounds(fig)
  const weight = cell >= 20 ? 3 : 1
  const occupied = new Set(fig.cells.map(([r, c]) => `${r - minR},${c - minC}`))
  for (const [r, c] of fig.cells) {
    const px = x + (c - minC) * cell
    const py = y + (r - minR) * cell
    canvas.rect(px + weight, py + weight, cell - weight * 2, cell - weight * 2, fill)
  }
  for (const [r, c] of fig.cells) {
    const rr = r - minR
    const cc = c - minC
    const px = x + cc * cell
    const py = y + rr * cell
    const edge = dim ? C.dim : outline
    if (!occupied.has(`${rr - 1},${cc}`)) canvas.rect(px, py, cell, weight, edge)
    if (!occupied.has(`${rr + 1},${cc}`)) canvas.rect(px, py + cell - weight, cell, weight, edge)
    if (!occupied.has(`${rr},${cc - 1}`)) canvas.rect(px, py, weight, cell, edge)
    if (!occupied.has(`${rr},${cc + 1}`)) canvas.rect(px + cell - weight, py, weight, cell, edge)
  }
  fig.dots.forEach((index, order) => {
    const at = fig.cells[index]
    if (!at) return
    const cx = x + (at[1] - minC) * cell + Math.floor(cell / 2)
    const cy = y + (at[0] - minR) * cell + Math.floor(cell / 2)
    const radius = Math.max(2, Math.floor(cell / 4))
    canvas.disc(cx, cy, radius, order === 0 ? C.red : dim ? C.dim : C.cyan)
    if (cell >= 20) canvas.text(cx - 2, cy - 3, String(order + 1), C.bg, 1)
  })
}

function drawContainer(
  canvas: PixelCanvas,
  filled: Set<string>,
  rows: number,
  x: number,
  y: number,
  cell: number,
): void {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < COLS; c++) {
      canvas.frame(x + c * cell, y + r * cell, cell, cell, C.grid, 1)
    }
    canvas.text(x + COLS * cell + 4, y + r * cell + 2, ROW_LABELS[rows - 1 - r], C.text, 1)
  }
  for (let c = 0; c < COLS; c++) {
    const label = String(c)
    canvas.text(x + c * cell + Math.floor((cell - label.length * 4) / 2), y + rows * cell + 4, label, C.text, 1)
  }
  for (const key of filled) {
    const [r, c] = key.split(',').map(Number)
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= rows || c < 0 || c >= COLS) continue
    const px = x + c * cell
    const py = y + r * cell
    const edge = 3
    canvas.rect(px + edge, py + edge, cell - edge * 2, cell - edge * 2, C.blueFill)
    if (!filled.has(`${r - 1},${c}`)) canvas.rect(px, py, cell, edge, C.blue)
    if (!filled.has(`${r + 1},${c}`)) canvas.rect(px, py + cell - edge, cell, edge, C.blue)
    if (!filled.has(`${r},${c - 1}`)) canvas.rect(px, py, edge, cell, C.blue)
    if (!filled.has(`${r},${c + 1}`)) canvas.rect(px + cell - edge, py, edge, cell, C.blue)
  }
  canvas.frame(x, y + (rows - 1) * cell, cell, cell, C.cyan, 2)
  canvas.disc(x + Math.floor(cell / 2), y + (rows - 1) * cell + Math.floor(cell / 2), 3, C.cyan)
}

export interface CardImages {
  container: Uint8Array
  cargo: Uint8Array
  figures: Uint8Array
}

/** Три PNG в стиле web view: оба контейнера, входящий груз и панель figure. */
export async function renderCardImages(session: CardSession, figures: FigureDef[]): Promise<CardImages> {
  const rows = session.rows
  const cell = 22
  const boardW = COLS * cell
  const boardH = rows * cell
  const labelW = 16
  const gap = 32
  const margin = 12
  const headH = 16
  const footH = 18
  const container = new PixelCanvas(
    margin * 2 + (boardW + labelW) * 2 + gap,
    margin + headH + boardH + footH + margin,
  )
  const youX = margin
  const botX = youX + boardW + labelW + gap
  const gridY = margin + headH
  container.text(youX, margin, 'YOU', C.text, 2)
  container.text(botX, margin, 'BOT', C.text, 2)
  drawContainer(container, session.you.filled, rows, youX, gridY, cell)
  drawContainer(container, session.opp.filled, rows, botX, gridY, cell)

  const cargo = new PixelCanvas(360, 160)
  const fig = session.pendingForYou
  cargo.text(12, 12, fig ? `INCOMING ${fig.label}` : 'INCOMING CARGO', C.cyan, 2)
  cargo.rect(12, 36, 336, 108, C.panel)
  cargo.frame(12, 36, 336, 108, C.cyan, 2)
  if (fig) {
    const { width, height } = figureBounds(fig)
    const drawCell = 28
    drawFigure(
      cargo,
      fig,
      Math.floor((360 - width * drawCell) / 2),
      Math.floor((108 - height * drawCell) / 2) + 36,
      drawCell,
      C.cyan,
      C.cyanSoft,
    )
  } else {
    cargo.text(150, 78, 'NONE', C.text, 2)
  }
  cargo.text(12, 150, 'DOT 1 RED  DOT 2 CYAN', C.text, 1)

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
    container: await container.png(),
    cargo: await cargo.png(),
    figures: await panel.png(),
  }
}
