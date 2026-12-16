// Print&Play PDF drawing (TO_DO 40). Adapts the Claude Design "PrintPlay Kit"
// layout conventions to the app's templates: Unicode Inter/JetBrains Mono,
// localized strings, figure numbers + dots in both drawn and cut-out form,
// copyright/watermark and an explicit no-garbage-text guarantee.
//
// Preconditions: a jsPDF document created in pt/A4; `lang` is a valid Lang.
// Postconditions: every rendered string passes through the embedded Unicode
// font, so Cyrillic is legible and no mojibake (e.g. "0;8G85 ...") is emitted.
// Invariants: container geometry matches ContainerGrid — row A at the bottom,
// entry A0 bottom-left; figures are outlines only (AGENTS.md §4).

import { jsPDF } from 'jspdf'
import { FIGURES, type Figure } from './figures'
import { translate, type Lang } from './i18n'
import { FONT_MONO, FONT_SANS, PRINT_FONTS } from './printPlayFonts'
import { err, ok, type Result } from './result'

type RGB = [number, number, number]

const BLUE: RGB = [31, 79, 130]
const CYAN: RGB = [31, 167, 163]
const RED: RGB = [214, 69, 111]
const GRAPHITE: RGB = [28, 31, 38]
const STEEL: RGB = [120, 128, 143]
const WASH: RGB = [236, 241, 245]
const ROW_LABELS = 'ABCDEFGHIJK'

const T = (lang: Lang, key: string, params?: Record<string, string | number>): string =>
  translate(lang, key, params)

interface PdfWritable {
  write(data: Blob): Promise<void>
  close(): Promise<void>
}

interface PdfSaveHandle {
  name?: string
  createWritable(): Promise<PdfWritable>
}

type PdfSavePicker = (options?: {
  suggestedName?: string
  types?: { description?: string; accept: Record<string, string[]> }[]
}) => Promise<PdfSaveHandle>

const PDF_TYPES = [{ description: 'PuzzleStow printable PDF', accept: { 'application/pdf': ['.pdf'] } }]

function pdfSavePicker(): PdfSavePicker | undefined {
  return (globalThis as { showSaveFilePicker?: PdfSavePicker }).showSaveFilePicker
}

function isSaveAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: string }).name === 'AbortError'
}

async function writePdfWithPicker(doc: jsPDF, name: string, pick: PdfSavePicker): Promise<Result<true, string>> {
  try {
    const handle = await pick({ suggestedName: name, types: PDF_TYPES })
    const writable = await handle.createWritable()
    await writable.write(doc.output('blob'))
    await writable.close()
    return ok(true as const)
  } catch (error) {
    return isSaveAbort(error) ? ok(true as const) : err(String(error))
  }
}

/** Opens Save As when supported; falls back to jsPDF download with the same default name. */
async function savePdf(doc: jsPDF, name: string): Promise<Result<true, string>> {
  const pick = pdfSavePicker()
  if (!pick) {
    doc.save(name)
    return ok(true as const)
  }
  return writePdfWithPicker(doc, name, pick)
}

/** Registers the embedded Unicode font faces on a jsPDF document. */
export function registerPrintFonts(doc: jsPDF): Result<true, string> {
  for (const face of PRINT_FONTS) {
    doc.addFileToVFS(face.vfs, face.base64)
    doc.addFont(face.vfs, face.family, face.style)
  }
  return ok(true as const)
}

function face(doc: jsPDF, family: string, style: 'normal' | 'bold', size: number, color: RGB): void {
  doc.setFont(family, style)
  doc.setFontSize(size)
  doc.setTextColor(...color)
}

/** Draws a faint diagonal watermark and the copyright baseline on every page. */
export function drawPageFurniture(doc: jsPDF, pageW: number, pageH: number, lang: Lang, page: number): void {
  face(doc, FONT_SANS, 'bold', 46, WASH)
  doc.text('PUZZLESTOW', pageW / 2, pageH / 2, { angle: 42, align: 'center' })
  doc.setDrawColor(...WASH)
  doc.setLineWidth(0.6)
  doc.line(40, pageH - 32, pageW - 40, pageH - 32)
  face(doc, FONT_SANS, 'normal', 8, STEEL)
  doc.text('© PuzzleStow · puzzlestow.com', 40, pageH - 20)
  doc.text(T(lang, 'Rules Beta, rev. 3 · geometry: otgruzka_figures.json'), 40, pageH - 9)
  doc.text(String(page), pageW - 40, pageH - 20, { align: 'right' })
}

function figureBounds(fig: Figure): { numR: number; numC: number } {
  const rows = fig.cells.map(([r]) => r)
  const cols = fig.cells.map(([, c]) => c)
  return {
    numR: Math.max(...rows) - Math.min(...rows) + 1,
    numC: Math.max(...cols) - Math.min(...cols) + 1,
  }
}

/** Draws a figure outline with reference dots and its number in a non-dot cell. */
export function drawFigureShape(doc: jsPDF, fig: Figure, ox: number, oy: number, cell: number): void {
  const minR = Math.min(...fig.cells.map(([r]) => r))
  const minC = Math.min(...fig.cells.map(([, c]) => c))
  doc.setDrawColor(...GRAPHITE)
  doc.setLineWidth(0.7)
  for (const [r, c] of fig.cells) {
    doc.rect(ox + (c - minC) * cell, oy + (r - minR) * cell, cell, cell, 'S')
  }
  const dotSet = new Set(fig.dots)
  fig.dots.forEach((idx, dotIdx) => {
    const [r, c] = fig.cells[idx]
    doc.setFillColor(...(dotIdx === 0 ? RED : CYAN))
    doc.circle(ox + (c - minC) * cell + cell / 2, oy + (r - minR) * cell + cell / 2,
      Math.max(1, cell * (dotIdx === 0 ? 0.16 : 0.13)), 'F')
  })
  const labelIdx = fig.cells.findIndex((_, i) => !dotSet.has(i))
  if (labelIdx < 0) return
  const [lr, lc] = fig.cells[labelIdx]
  face(doc, FONT_SANS, 'bold', Math.max(6, Math.min(cell * 0.55, 12)), GRAPHITE)
  doc.text(String(fig.id).padStart(2, '0'), ox + (lc - minC) * cell + cell / 2,
    oy + (lr - minR) * cell + cell / 2 + 2, { align: 'center' })
}

/** Draws a drawn (reference) figure card: shape, number and cell count. */
export function drawFigureCard(doc: jsPDF, fig: Figure, x: number, y: number, card: number): void {
  const b = figureBounds(fig)
  const cell = Math.min(card / Math.max(b.numR, b.numC), 15)
  const ox = x + (card - b.numC * cell) / 2
  const oy = y + (card - b.numR * cell) / 2
  drawFigureShape(doc, fig, ox, oy, cell)
  face(doc, FONT_MONO, 'bold', 8, BLUE)
  doc.text(`#${String(fig.id).padStart(2, '0')}`, x, y - 5)
  face(doc, FONT_MONO, 'normal', 7, STEEL)
  doc.text(`${fig.size} кл.`, x + card, y - 5, { align: 'right' })
}

/** Draws a container grid in app canon: columns below, rows on the right, A0 marked. */
export function drawContainerGrid(doc: jsPDF, x0: number, y0: number, cell: number, rows: number, showJK: boolean): void {
  const width = 15 * cell
  const height = rows * cell
  doc.setDrawColor(...GRAPHITE)
  doc.setLineWidth(0.6)
  for (let c = 0; c <= 15; c++) doc.line(x0 + c * cell, y0, x0 + c * cell, y0 + height)
  for (let r = 0; r <= rows; r++) doc.line(x0, y0 + r * cell, x0 + width, y0 + r * cell)
  doc.setLineWidth(1.1)
  doc.rect(x0, y0, width, height)
  const labelSize = Math.max(7, cell * 0.24)
  const labelGap = Math.max(12, cell * 0.32)
  face(doc, FONT_MONO, 'bold', labelSize, BLUE)
  // App canon (not the kit): columns 0–14 BELOW the grid with a real gap from
  // the bottom line, rows A–J/K only on the RIGHT. Row A stays at the bottom.
  for (let r = 0; r < rows; r++) {
    const label = ROW_LABELS[rows - 1 - r]
    doc.text(label, x0 + width + 9, y0 + r * cell + cell / 2 + 3)
  }
  for (let c = 0; c < 15; c++) {
    doc.text(String(c), x0 + c * cell + cell / 2, y0 + height + labelGap, { align: 'center' })
  }
  drawEntryCell(doc, x0, y0 + (rows - 1) * cell, cell)
  if (showJK && rows === 11) drawJKSeparator(doc, x0, y0, cell, width)
}

function drawEntryCell(doc: jsPDF, x: number, y: number, cell: number): void {
  doc.setFillColor(209, 239, 238)
  doc.setDrawColor(...CYAN)
  doc.setLineWidth(1.2)
  doc.rect(x, y, cell, cell, 'FD')
  face(doc, FONT_MONO, 'bold', Math.max(6, cell * 0.28), CYAN)
  doc.text('A0', x + cell / 2, y + cell / 2 + 2, { align: 'center' })
}

function drawJKSeparator(doc: jsPDF, x0: number, y0: number, cell: number, width: number): void {
  doc.setDrawColor(...CYAN)
  doc.setLineWidth(1.5)
  doc.setLineDashPattern([4, 3], 0)
  doc.line(x0, y0 + cell, x0 + width, y0 + cell)
  doc.setLineDashPattern([], 0)
}

/** Draws the closed-rows tracker (five empty boxes) used on both player cards. */
export function drawClosedTracker(doc: jsPDF, x: number, y: number, lang: Lang): void {
  face(doc, FONT_MONO, 'bold', 8, BLUE)
  doc.text(T(lang, 'CLOSED ROWS / COLUMNS'), x, y)
  doc.setDrawColor(...CYAN)
  doc.setLineWidth(0.8)
  for (let i = 0; i < 5; i++) doc.rect(x + i * 15, y + 5, 12, 12)
}

/** Draws a sheet heading with the brand bar, title and subtitle. */
export function drawSheetHeading(doc: jsPDF, x: number, title: string, subtitle: string, pageW: number): void {
  doc.setFillColor(...CYAN)
  doc.rect(0, 0, 105, 6, 'F')
  doc.setFillColor(...BLUE)
  doc.rect(105, 0, pageW - 105, 6, 'F')
  face(doc, FONT_SANS, 'bold', 17, GRAPHITE)
  doc.text('PUZZLESTOW', x, 27)
  face(doc, FONT_SANS, 'normal', 10, GRAPHITE)
  doc.text(title, x, 42)
  face(doc, FONT_SANS, 'normal', 8.5, STEEL)
  doc.text(doc.splitTextToSize(subtitle, pageW - 2 * x), x, 55)
}

const PACK_FILENAME = 'PuzzleStow_PrintPlay_Complete_Pack.pdf'
const CUT_FILENAME = 'PuzzleStow_CutOut_Figures.pdf'

function containerFilename(rows: number, showJK: boolean): string {
  return `PuzzleStow_Container_15x${rows}_${showJK ? 'Beginner' : 'Standard'}.pdf`
}

const PORTRAIT: [number, number] = [595.28, 841.89]
const LANDSCAPE: [number, number] = [841.89, 595.28]

// The 11-row field starts higher so its bottom column labels clear the footer.
function containerTop(rows: number): number {
  return rows === 11 ? 43 : 62
}

function heading(doc: jsPDF, lang: Lang, title: string, subtitle: string, pageW: number): void {
  drawSheetHeading(doc, 40, title, subtitle, pageW)
  face(doc, FONT_SANS, 'normal', 8, STEEL)
  doc.text(T(lang, 'All you need is a sheet of grid paper and a pen.'), 40, 68)
}

function drawCover(doc: jsPDF, lang: Lang): void {
  const [w, h] = PORTRAIT
  doc.setFillColor(...GRAPHITE)
  doc.rect(0, 0, w, h, 'F')
  doc.setFillColor(...CYAN)
  doc.rect(52, 74, 128, 4, 'F')
  face(doc, FONT_SANS, 'bold', 36, [245, 247, 250])
  doc.text('PUZZLESTOW', 52, 120)
  face(doc, FONT_SANS, 'bold', 15, CYAN)
  doc.text(T(lang, 'PRINT & PLAY — Complete Pack'), 52, 144)
  face(doc, FONT_SANS, 'normal', 10, [206, 213, 222])
  doc.text(T(lang, 'All you need is a sheet of grid paper and a pen.'), 52, 170)
  drawCoverLists(doc, lang, w)
  drawScaleRuler(doc, lang, 52, 692)
  face(doc, FONT_SANS, 'normal', 8, STEEL)
  doc.text('puzzlestow.com · ' + T(lang, 'Rules Beta, rev. 3 · geometry: otgruzka_figures.json'), 52, 758)
}

function drawCoverLists(doc: jsPDF, lang: Lang, pageW: number): void {
  face(doc, FONT_SANS, 'bold', 12, CYAN)
  doc.text(T(lang, "What's in this pack"), 52, 214)
  const items = [
    '- 2 container views (15×11 Beginner and 15×10 Standard) — one player set',
    '- 27 cargo figures — drawing reference with dots and numbers',
    '- 1 player card with brief rules',
    '- Cut-Out Figures — one set to print and cut',
  ]
  face(doc, FONT_SANS, 'normal', 10, [206, 213, 222])
  items.forEach((key, i) => doc.text(T(lang, key), 60, 234 + i * 16, { maxWidth: pageW - 110 }))
  face(doc, FONT_SANS, 'bold', 12, CYAN)
  doc.text(T(lang, 'Printing'), 52, 332)
  const print = [
    '- Scale 100%. Turn off “Fit to page” — otherwise figures will not match the field.',
    '- Paper. Rules and cards — plain A4. Fields and figures — cardstock 200–250 g/m² if available.',
    '- Cutting. Cut exactly along the outer contour of each figure and each field frame.',
  ]
  face(doc, FONT_SANS, 'normal', 10, [206, 213, 222])
  print.forEach((key, i) => doc.text(doc.splitTextToSize(T(lang, key), pageW - 110), 60, 352 + i * 42))
}

function drawScaleRuler(doc: jsPDF, lang: Lang, x: number, y: number): void {
  face(doc, FONT_SANS, 'bold', 12, CYAN)
  doc.text(T(lang, 'Scale check'), x, y - 24)
  face(doc, FONT_SANS, 'normal', 9, [206, 213, 222])
  doc.text(doc.splitTextToSize(T(lang,
    'After printing, hold a ruler to this page: the segment below must be exactly 50 mm. If not, print the field and figure pages again without scaling.'), 490), x, y - 10)
  doc.setDrawColor(...CYAN)
  doc.setLineWidth(1)
  doc.line(x, y + 18, x + 141.73, y + 18)
  doc.line(x, y + 13, x, y + 23)
  doc.line(x + 141.73, y + 13, x + 141.73, y + 23)
  face(doc, FONT_MONO, 'bold', 9, CYAN)
  doc.text(T(lang, '50 mm'), x + 149, y + 21)
}

const RULE_ROWS: [string, string][] = [
  ['Support', 'No figure may float — every cell rests on row A or on an already placed figure.'],
  ['Steps (max 3)', 'Height difference between adjacent columns must not exceed 3 cells.'],
  ['Overhang', "More than half of a figure's contact footprint may not hang unsupported on any one side — overhangs on opposite sides are measured separately. Beyond the threshold the bilateral fair-play OK is required."],
  ['Return Path', 'After placing a figure, a passable path back to exit A0 must remain open.'],
  ['Row/Column Closure', 'Win by closing 5 rows/columns combined, or by your opponent having no legal placement.'],
  ['No Immediate Repeat', 'A player may not request the same figure the opponent has just requested.'],
]

function drawRulesSheet(doc: jsPDF, lang: Lang): void {
  const [w] = PORTRAIT
  heading(doc, lang, T(lang, 'Rules Summary'), T(lang, '1 cell = 16 mm · print 100% — fit to page OFF'), w)
  let y = 92
  for (const [titleKey, bodyKey] of RULE_ROWS) {
    face(doc, FONT_SANS, 'bold', 10, BLUE)
    doc.text(T(lang, titleKey) + ':', 40, y)
    face(doc, FONT_SANS, 'normal', 9, GRAPHITE)
    const lines = doc.splitTextToSize(T(lang, bodyKey), w - 80 - 140)
    doc.text(lines, 180, y)
    y += 16 * Math.max(1, lines.length) + 8
  }
  face(doc, FONT_SANS, 'bold', 9, GRAPHITE)
  doc.text(doc.splitTextToSize(T(lang,
    'Move notation: [figure number][row1][col1][row2][col2] — e.g. figure F10 to points A12 and C14 → 10A12C14 (01 = 1)'), w - 80), 40, y + 6)
}

function drawPlayerCardSheet(doc: jsPDF, lang: Lang): void {
  const [w] = PORTRAIT
  const cardW = w / 2 - 50
  heading(doc, lang, T(lang, 'Player Card'), T(lang, '1 cell = 16 mm · print 100% — fit to page OFF'), w)
  drawPlayerCard(doc, lang, (w - cardW) / 2, 92, cardW)
}

const TURN_KEYS = [
  '1. The opponent names a figure (1–27).',
  '2. Place it in your container (support, overhang ≤50% without fair play, return path to A0).',
  '3. Report the reference coordinates to the opponent.',
  '4. Name any figure except the one the opponent just requested.',
]

function drawPlayerCard(doc: jsPDF, lang: Lang, x: number, y: number, w: number): void {
  doc.setFillColor(...GRAPHITE)
  doc.roundedRect(x, y, w, 610, 4, 4, 'F')
  doc.setFillColor(...BLUE)
  doc.roundedRect(x, y, w, 30, 4, 4, 'F')
  face(doc, FONT_SANS, 'bold', 11, [245, 247, 250])
  doc.text('PUZZLESTOW — ' + T(lang, 'Player Card').toUpperCase(), x + 12, y + 20)
  face(doc, FONT_SANS, 'bold', 10, CYAN)
  doc.text(T(lang, 'Turn order'), x + 12, y + 52)
  face(doc, FONT_SANS, 'normal', 8.5, [206, 213, 222])
  const cy = drawTurnLines(doc, lang, x, w, y + 68)
  drawCardTail(doc, lang, x, cy + 12, w)
}

function drawTurnLines(doc: jsPDF, lang: Lang, x: number, w: number, start: number): number {
  let cy = start
  for (const key of TURN_KEYS) {
    const lines = doc.splitTextToSize(T(lang, key), w - 24) as string[]
    doc.text(lines, x + 12, cy)
    cy += 10 * Math.max(1, lines.length) + 8
  }
  return cy
}

function drawCardTail(doc: jsPDF, lang: Lang, x: number, y: number, w: number): void {
  face(doc, FONT_SANS, 'bold', 10, CYAN)
  doc.text(T(lang, 'NOT ALLOWED'), x + 12, y)
  face(doc, FONT_SANS, 'normal', 8.5, [206, 213, 222])
  doc.text(T(lang, '- Mirror a figure'), x + 12, y + 16)
  doc.text(T(lang, '- Move an already placed figure'), x + 12, y + 30)
  doc.text(T(lang, "- Repeat the opponent's last request"), x + 12, y + 44)
  face(doc, FONT_SANS, 'bold', 10, CYAN)
  doc.text(T(lang, 'Scoring'), x + 12, y + 72)
  face(doc, FONT_SANS, 'normal', 8.5, [206, 213, 222])
  doc.text(doc.splitTextToSize(T(lang,
    'Closing 5+ rows/columns: your actual score (may exceed 5). Opponent stuck, surrendered or violated rules: you get 5, they keep their actual closures. Both out of figures: compare actual closures.'), w - 24), x + 12, y + 88)
  doc.setDrawColor(...CYAN)
  doc.setLineWidth(0.8)
  for (let i = 0; i < 5; i++) doc.rect(x + 12 + i * 15, y + 168, 12, 12)
}

function drawFigureReferenceSheet(doc: jsPDF, lang: Lang, startY: number): void {
  const [w] = PORTRAIT
  heading(doc, lang, T(lang, 'Figure Reference — All 27 Figures'),
    T(lang, '1 cell = 16 mm · print 100% — fit to page OFF'), w)
  face(doc, FONT_SANS, 'normal', 8.5, STEEL)
  doc.text(doc.splitTextToSize(T(lang,
    'Every figure carries its number and reference dots. The red dot is dot 1 — the first point you place or click (left in the original figure). When drawing figures on paper, writing the figure number inside the shape is mandatory.'), w - 80), 40, startY)
  face(doc, FONT_SANS, 'bold', 9, GRAPHITE)
  doc.text(T(lang, 'Наличие номера на фигурах при отрисовке обязательно.'), 40, startY + 32)
  const cols = 6
  const card = (w - 80 - (cols - 1) * 12) / cols
  FIGURES.forEach((fig, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    drawFigureCard(doc, fig, 40 + col * (card + 12), startY + 66 + row * (card + 30), card)
  })
}

function drawContainerSheet(doc: jsPDF, lang: Lang, rows: number, showJK: boolean, player: number, pageW: number, pageH: number, top: number, name = ''): void {
  doc.setFillColor(...CYAN)
  doc.rect(0, 0, 105, 6, 'F')
  doc.setFillColor(...BLUE)
  doc.rect(105, 0, pageW - 105, 6, 'F')
  face(doc, FONT_SANS, 'bold', 14, GRAPHITE)
  const noun = T(lang, 'Playing field')
  doc.text(`PUZZLESTOW — ${noun} · ${T(lang, 'Player')} ${player}`, 40, 22)
  face(doc, FONT_SANS, 'normal', 8, STEEL)
  doc.text(`${name ? name + ' · ' : ''}${T(lang, '1 cell = 16 mm · print 100% — fit to page OFF')}`, 40, 36)
  drawClosedTracker(doc, pageW - 200, 12, lang)
  const cell = 45.354
  drawContainerGrid(doc, (pageW - 15 * cell) / 2, top, cell, rows, showJK)
  void pageH
}

const CUT_CELL = 45.354
const CUT_CARD_W = 5 * CUT_CELL + 18
const CUT_CARD_H = 3 * CUT_CELL + 34
const CUT_ROW_PITCH = CUT_CARD_H + 4
const CUT_ROWS_PER_PAGE = 4
const CUT_COLS = 2

function drawCutOutCard(doc: jsPDF, fig: Figure, x: number, y: number): void {
  doc.setDrawColor(...GRAPHITE)
  doc.setLineWidth(0.7)
  doc.setLineDashPattern([4, 3], 0)
  doc.roundedRect(x, y, CUT_CARD_W, CUT_CARD_H, 3, 3, 'S')
  doc.setLineDashPattern([], 0)
  face(doc, FONT_MONO, 'bold', 9, BLUE)
  doc.text(`#${String(fig.id).padStart(2, '0')}`, x + 6, y + 14)
  face(doc, FONT_MONO, 'normal', 8, STEEL)
  doc.text(`${fig.size} кл.`, x + CUT_CARD_W - 6, y + 14, { align: 'right' })
  const b = figureBounds(fig)
  drawFigureShape(doc, fig, x + (CUT_CARD_W - b.numC * CUT_CELL) / 2,
    y + 26 + (3 * CUT_CELL - b.numR * CUT_CELL) / 2, CUT_CELL)
}

function drawCutOutSetPage(doc: jsPDF, lang: Lang, title: string, pageNo: number): number {
  const [w, h] = PORTRAIT
  drawPageFurniture(doc, w, h, lang, pageNo)
  drawSheetHeading(doc, 40, title, T(lang, '1 cell = 16 mm · print 100% — fit to page OFF'), w)
  face(doc, FONT_SANS, 'normal', 8.5, STEEL)
  const note = T(lang,
    'Cut along the dashed lines. Every token carries its number and reference dots (red = dot 1). Tokens are printed at the container cell scale — place them straight into the printed grids.')
  const lines = doc.splitTextToSize(note, w - 80) as string[]
  doc.text(lines, 40, 68)
  const y = 68 + lines.length * 10 + 8
  face(doc, FONT_SANS, 'bold', 9, GRAPHITE)
  doc.text(T(lang, 'Наличие номера на фигурах при отрисовке обязательно.'), 40, y)
  return y + 18
}

function drawCutOutSet(doc: jsPDF, lang: Lang, title: string, firstPage: number, fresh: boolean): number {
  const [w, h] = PORTRAIT
  if (fresh) doc.addPage([...PORTRAIT], 'portrait')
  let top = drawCutOutSetPage(doc, lang, title, firstPage)
  const perPage = CUT_COLS * CUT_ROWS_PER_PAGE
  const pages = Math.ceil(FIGURES.length / perPage)
  for (let p = 0; p < pages; p++) {
    if (p > 0) {
      doc.addPage([...PORTRAIT], 'portrait')
      top = drawCutOutSetPage(doc, lang, title, firstPage + p)
    }
    for (let i = 0; i < perPage; i++) {
      const fig = FIGURES[p * perPage + i]
      if (!fig) break
      const col = i % CUT_COLS
      const row = Math.floor(i / CUT_COLS)
      drawCutOutCard(doc, fig, 40 + col * (CUT_CARD_W + 14), top + row * CUT_ROW_PITCH)
    }
  }
  void w; void h
  return pages
}

/** Exports one container template sheet for the given row count. */
export async function exportContainerTemplatePdf(lang: Lang, rows: 10 | 11, showJK: boolean, name: string): Promise<Result<true, string>> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' })
  registerPrintFonts(doc)
  drawPageFurniture(doc, ...LANDSCAPE, lang, 1)
  drawContainerSheet(doc, lang, rows, showJK, 1, ...LANDSCAPE, containerTop(rows), name)
  return savePdf(doc, containerFilename(rows, showJK))
}

/** Exports one cut-out set of cargo figures at the container cell scale. */
export async function exportCutOutFiguresPdf(lang: Lang): Promise<Result<true, string>> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  registerPrintFonts(doc)
  drawCutOutSet(doc, lang, T(lang, 'Cut-Out Figures — Player Set'), 1, false)
  return savePdf(doc, CUT_FILENAME)
}

/** Exports the one-player Complete Pack based on the source PrintPlay Kit. */
export async function exportCompletePackPdf(lang: Lang): Promise<Result<true, string>> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  registerPrintFonts(doc)
  drawCover(doc, lang)
  doc.addPage()
  drawPageFurniture(doc, ...PORTRAIT, lang, 2)
  drawRulesSheet(doc, lang)
  doc.addPage()
  drawPageFurniture(doc, ...PORTRAIT, lang, 3)
  drawPlayerCardSheet(doc, lang)
  doc.addPage([...LANDSCAPE], 'landscape')
  drawPageFurniture(doc, ...LANDSCAPE, lang, 4)
  drawContainerSheet(doc, lang, 11, true, 1, ...LANDSCAPE, containerTop(11))
  doc.addPage([...LANDSCAPE], 'landscape')
  drawPageFurniture(doc, ...LANDSCAPE, lang, 5)
  drawContainerSheet(doc, lang, 10, false, 1, ...LANDSCAPE, containerTop(10))
  doc.addPage([...PORTRAIT], 'portrait')
  drawPageFurniture(doc, ...PORTRAIT, lang, 6)
  drawFigureReferenceSheet(doc, lang, 96)
  drawCutOutSet(doc, lang, T(lang, 'Cut-Out Figures — Player Set'), 7, true)
  return savePdf(doc, PACK_FILENAME)
}
