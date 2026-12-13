// ── Карточки бота картинками: контейнеры, входящий груз, панель figure ───────
// Рисуем самостоятельно без canvas/sharp: один PNG-кодер работает и в Node, и в
// Deno. Стиль приближен к web view: тёмный фон, сетка, синий контур установлен-
// ного груза, бирюзовый контур входящего груза, красная точка 1 (левая).

import { COLS, ROW_LABELS, computeDeadCells, type Cells, type FigureDef } from '../src/engine/rules.ts'
import { ATLAS, ATLAS_DATA, type AtlasStyle } from './font-atlas.ts'
import { t } from './i18n.ts'
import type { CardSession } from './moveCard.ts'
import { encodePng } from './png.ts'

type Color = readonly [number, number, number, number]

export const C = {
  bg: [15, 22, 30, 255] as Color,
  panel: [19, 29, 38, 255] as Color,
  grid: [36, 59, 71, 255] as Color,
  blueFill: [27, 58, 89, 255] as Color,
  blue: [76, 127, 180, 255] as Color,
  cyan: [47, 168, 163, 255] as Color,
  cyanSoft: [31, 90, 91, 255] as Color,
  red: [229, 72, 107, 255] as Color,
  // «Мёртвые» клетки: 8% заливки и 56% контура красного — как C.red14 / C.red90 в web.
  deadFill: [32, 26, 36, 255] as Color,
  deadStroke: [136, 50, 73, 255] as Color,
  text: [167, 183, 198, 255] as Color,
  deck: [245, 247, 250, 255] as Color,
  dim: [57, 67, 79, 255] as Color,
  dimFill: [35, 47, 58, 255] as Color,
}

// ── Шрифты дизайн-системы ───────────────────────────────────────────────────
// Текст на карточках идёт Inter (интерфейс) и JetBrains Mono (нотация и
// координаты) — теми же, что в web, а не пиксельным 3×5. Атлас глифов в
// градациях серого собирает `bot/tools/build-font-atlas.py`; здесь он только
// раскладывается по пикселям и кладётся с альфа-смешением.

const GLYPH_PIXELS: Uint8Array = (() => {
  const binary = atob(ATLAS_DATA)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
})()

/** Стили атласа: mono — координаты и номера, body — подписи, head — заголовки. */
export type FontStyle = 'mono10' | 'mono13' | 'mono15Bold' | 'mono34' | 'body14' | 'title18' | 'head20'

function styleOf(font: FontStyle): AtlasStyle {
  return ATLAS[font]
}

/** Ширина строки в пикселях. */
export function measureText(value: string, font: FontStyle = 'body14'): number {
  const style = styleOf(font)
  let width = 0
  for (const char of value) width += (style.glyphs[char] ?? style.glyphs[' '])[4] + style.track
  return value.length === 0 ? 0 : Math.max(0, width - style.track)
}

/**
 * Перенос длинной подписи по ширине. Разбиение — по словам; слово длиннее
 * строки остаётся как есть, чтобы не резать нотацию посреди координаты.
 */
export function wrapText(value: string, maxWidth: number, font: FontStyle = 'body14'): string[] {
  const lines: string[] = []
  for (const paragraph of value.split('\n')) {
    let current = ''
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = current ? `${current} ${word}` : word
      if (current && measureText(next, font) > maxWidth) {
        lines.push(current)
        current = word
      } else {
        current = next
      }
    }
    lines.push(current)
  }
  return lines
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

  measure(value: string, font: FontStyle = 'body14'): number {
    return measureText(value, font)
  }

  /** Высота прописных — по ней текст центрируется в клетке. */
  capHeight(font: FontStyle = 'body14'): number {
    return styleOf(font).cap
  }

  /** Высота строки с интерлиньяжем — шаг для многострочных подписей. */
  lineHeight(font: FontStyle = 'body14'): number {
    return styleOf(font).line
  }

  /**
   * Текст по верхней границе прописных (не по базовой линии): так подписи
   * проще ставить в сетке. `y` — верх «капса», а не верх глифа.
   */
  text(x: number, y: number, value: string, color: Color, font: FontStyle = 'body14'): void {
    const style = styleOf(font)
    const shift = style.ascent - style.cap
    let pen = x
    for (const char of value) {
      const [w, h, ox, oy, adv, at] = style.glyphs[char] ?? style.glyphs[' ']
      this.blit(pen + ox, y + oy - shift, w, h, GLYPH_PIXELS.subarray(at, at + w * h), color)
      pen += adv + style.track
    }
  }

  /** Текст, центрированный по точке: горизонталь — measure, вертикаль — cap. */
  textCenter(cx: number, cy: number, value: string, color: Color, font: FontStyle = 'body14'): void {
    this.text(
      Math.round(cx - measureText(value, font) / 2),
      Math.round(cy - styleOf(font).cap / 2),
      value,
      color,
      font,
    )
  }

  /** Наложить глиф: альфа-канал атласа смешивается с уже нарисованным фоном. */
  private blit(x: number, y: number, w: number, h: number, alpha: Uint8Array, color: Color): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const a = alpha[dy * w + dx]
        if (a === 0) continue
        const px = x + dx
        const py = y + dy
        if (px < 0 || py < 0 || px >= this.width || py >= this.height) continue
        const at = (py * this.width + px) * 4
        if (a === 255) {
          this.data[at] = color[0]
          this.data[at + 1] = color[1]
          this.data[at + 2] = color[2]
        } else {
          const inv = 255 - a
          this.data[at] = Math.round((color[0] * a + this.data[at] * inv) / 255)
          this.data[at + 1] = Math.round((color[1] * a + this.data[at + 1] * inv) / 255)
          this.data[at + 2] = Math.round((color[2] * a + this.data[at + 2] * inv) / 255)
        }
        this.data[at + 3] = 255
      }
    }
  }

  png(): Uint8Array {
    return encodePng(this.width, this.height, this.data)
  }
}

export function figureBounds(fig: FigureDef): { minR: number; minC: number; height: number; width: number } {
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

/**
 * Номер фигуры по центру клетки; светлый на тёмной заливке, как в web.
 * Мелкие клетки (крупные фигуры на карточке груза) получают мелкий кегль,
 * иначе двузначный номер упирается в рамку.
 */
function drawCellNumber(
  canvas: PixelCanvas,
  label: string,
  cx: number,
  cy: number,
  cell: number,
  color: Color,
): void {
  canvas.textCenter(cx, cy, label, color, cell >= 26 ? 'mono13' : 'mono10')
}

/**
 * Фигура рисуется ПОКЛЕТОЧНО: каждая клетка — отдельный квадрат с заливкой и
 * контуром и тёмным зазором между клетками. Это точный двойник web-версии
 * (ContainerGrid / FigurePreview), где фигура читается как сетка, а не как
 * один слитый силуэт. Номер фигуры — по центру клетки (как `pieces` в web).
 */
export function drawFigure(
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
      C.deck,
    )
  }
}

/**
 * Короткая запись груза: номера через запятую, без ведущих нулей (6, а не 06).
 * `prefix` («Загрузки:») ставится перед первым номером, перенос — по ширине.
 */
function buildListLines(
  pieces: { id: number; cells: Cells }[],
  maxWidth: number,
  prefix = '',
): string[] {
  if (pieces.length === 0) return []
  const lines: string[] = []
  let current = prefix
  let firstOnLine = true
  for (const piece of pieces) {
    const part = String(piece.id)
    const next = `${current}${firstOnLine ? ' ' : ', '}${part}`
    if (!firstOnLine && measureText(next) > maxWidth) {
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
  lines: string[],
  listTop: number,
): void {
  const gap = Math.max(1, Math.round(cell * 0.08))
  const weight = 2
  const inner = cell - gap * 2
  const mono = 'mono13' as const
  const capH = canvas.capHeight(mono)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < COLS; c++) {
      canvas.frame(x + c * cell, y + r * cell, cell, cell, C.grid, 1)
    }
    // Буква ряда по центру строки (valign=center), K сверху, A внизу.
    canvas.text(
      x + COLS * cell + 6,
      y + r * cell + Math.round((cell - capH) / 2),
      ROW_LABELS[rows - 1 - r],
      C.text,
      mono,
    )
  }
  for (let c = 0; c < COLS; c++) {
    const label = String(c)
    canvas.text(
      x + c * cell + Math.round((cell - canvas.measure(label, mono)) / 2),
      y + rows * cell + 5,
      label,
      C.text,
      mono,
    )
  }
  // 44f: замурованные пустые клетки получают красный контур и жирный «X» —
  // ровно как computeDeadCells + X в web ContainerGrid. Заливка идёт под грузом.
  for (const key of computeDeadCells(filled, rows)) {
    const [r, c] = key.split(',').map(Number)
    if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || r >= rows || c < 0 || c >= COLS) continue
    const px = x + c * cell + gap
    const py = y + r * cell + gap
    canvas.rect(px, py, inner, inner, C.deadFill)
    canvas.frame(px, py, inner, inner, C.deadStroke, 1)
    canvas.textCenter(x + c * cell + Math.floor(cell / 2), y + r * cell + Math.floor(cell / 2), 'X', C.red, 'mono15Bold')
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
      C.deck,
    )
  }
  // Вход A0 — голубая рамка и точка.
  canvas.frame(x + gap, y + (rows - 1) * cell + gap, inner, inner, C.cyan, 2)
  canvas.disc(x + Math.floor(cell / 2), y + (rows - 1) * cell + Math.floor(cell / 2), Math.max(2, Math.floor(cell / 7)), C.cyan)

  // «Загрузки:» + краткий список номеров под контейнером (без ведущего нуля).
  lines.forEach((line, i) => {
    canvas.text(x + 1, listTop + i * canvas.lineHeight('body14'), line, C.text, 'body14')
  })
}

export interface CardImages {
  container: Uint8Array
  cargo: Uint8Array
  figures: Uint8Array
}

/** Три PNG в стиле web view: оба контейнера, входящий груз и панель figure. */
export function renderCardImages(session: CardSession, figures: FigureDef[]): CardImages {
  const lang = session.lang
  const rows = session.rows
  const cell = 30
  const boardW = COLS * cell
  const boardH = rows * cell
  const labelW = 18
  const gap = 44
  const margin = 16
  const headH = 36
  const colRowH = 26
  const loadsLabel = t(lang, 'cardLoads')
  const youLines = buildListLines(session.you.pieces ?? [], boardW - 2, loadsLabel)
  const oppLines = buildListLines(session.opp.pieces ?? [], boardW - 2, loadsLabel)
  const listLines = Math.max(youLines.length, oppLines.length)
  const container = new PixelCanvas(
    margin * 2 + (boardW + labelW) * 2 + gap,
    margin + headH + boardH + colRowH + listLines * ATLAS.body14.line + margin,
  )
  const youX = margin
  const botX = youX + boardW + labelW + gap
  const gridY = margin + headH
  const listTop = gridY + boardH + colRowH
  container.text(youX, margin, t(lang, 'cardYou'), C.text, 'head20')
  container.text(botX, margin, t(lang, 'cardOpp'), C.text, 'head20')
  drawContainer(container, session.you.filled, session.you.pieces ?? [], rows, youX, gridY, cell, youLines, listTop)
  drawContainer(container, session.opp.filled, session.opp.pieces ?? [], rows, botX, gridY, cell, oppLines, listTop)

  const cargo = new PixelCanvas(380, 196)
  const fig = session.pendingForYou
  const box = { x: 14, y: 40, w: 352, h: 120 }
  cargo.rect(box.x, box.y, box.w, box.h, C.panel)
  cargo.frame(box.x, box.y, box.w, box.h, C.cyan, 2)
  if (fig) {
    cargo.text(14, 12, t(lang, 'cardIncoming', { fig: fig.label }), C.cyan, 'title18')
    const { width, height } = figureBounds(fig)
    // Поклеточно, с зазором и номером по центру — как FigurePreview в web.
    const drawCell = Math.max(12, Math.min(32, Math.floor(320 / width), Math.floor(104 / height)))
    drawFigure(
      cargo,
      fig,
      Math.floor((380 - width * drawCell) / 2),
      box.y + Math.floor((box.h - height * drawCell) / 2),
      drawCell,
      C.cyan,
      C.cyanSoft,
      { number: true },
    )
    cargo.text(14, 172, t(lang, 'cardDots'), C.text, 'body14')
  } else if (session.phase === 'you_order') {
    // Фаза заказа: место входящего груза занимает карточка-инструкция, чтобы
    // три PNG не переставлялись между ходами. Номер вводится текстом.
    cargo.text(14, 12, t(lang, 'cardOrder'), C.cyan, 'title18')
    cargo.textCenter(190, box.y + box.h / 2, '1–27', C.deck, 'mono34')
    cargo.text(14, 172, t(lang, 'cardOrderHint'), C.text, 'body14')
  } else {
    cargo.text(14, 12, t(lang, 'cardIncoming', { fig: '' }).trim(), C.cyan, 'title18')
    cargo.textCenter(190, box.y + box.h / 2, t(lang, 'cardNoCargo'), C.text, 'title18')
    cargo.text(14, 172, t(lang, 'cardDots'), C.text, 'body14')
  }

  // Панель показывает тот набор, из которого игрок делает следующий выбор:
  // при заказе — груз бота, при размещении — собственный оставшийся груз.
  const shown = session.phase === 'you_order' ? session.opp.available : session.you.available
  const availableFigures = figures.filter((figure) => shown.has(figure.id))
  const cols = 5
  const panelRows = Math.max(1, Math.ceil(availableFigures.length / cols))
  const panel = new PixelCanvas(cols * 74 + 20, 30 + panelRows * 64 + 10)
  panel.text(10, 8, t(lang, 'cardAvailable'), C.text, 'body14')
  if (availableFigures.length === 0) panel.text(10, 30, t(lang, 'cardEmpty'), C.dim, 'title18')
  availableFigures.forEach((figure, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    const x = 10 + col * 74
    const y = 30 + row * 64
    panel.rect(x, y, 68, 58, C.panel)
    panel.frame(x, y, 68, 58, C.grid, 1)
    panel.text(x + 5, y + 6, figure.label, C.text, 'mono13')
    const { width, height } = figureBounds(figure)
    const drawCell = 10
    drawFigure(
      panel,
      figure,
      x + Math.floor((68 - width * drawCell) / 2),
      y + 18 + Math.floor((36 - height * drawCell) / 2),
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
