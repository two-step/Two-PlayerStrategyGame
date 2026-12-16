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

function containerName(rows: number): string {
  return rows === 11 ? '15×11 Beginner' : '15×10 Standard'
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
  doc.text(T(lang, 'PRINT & PLAY — print set'), 52, 144)
  face(doc, FONT_SANS, 'normal', 10, [206, 213, 222])
  doc.text(doc.splitTextToSize(T(lang,
    'A strategy game about placing cargo in a container, where your opponent chooses the cargo for you. This print version lets you play on paper and cardboard — no website or app needed.'), w - 104), 52, 170)
  drawCoverLists(doc, lang, w)
  drawScaleRuler(doc, lang, 52, 692)
  face(doc, FONT_SANS, 'normal', 8, STEEL)
  doc.text('puzzlestow.com · ' + T(lang, 'Rules Beta, rev. 3 · geometry: otgruzka_figures.json'), 52, 758)
}

function drawCoverLists(doc: jsPDF, lang: Lang, pageW: number): void {
  face(doc, FONT_SANS, 'bold', 12, CYAN)
  doc.text(T(lang, "What's in this pack"), 52, 214)
  const items = [
    '• 2 container views (15×11 Beginner and 15×10 Standard) — one-player set',
    '• 27 cargo figures — drawing reference with dots and numbers',
    '• 1 player card with brief rules',
    '• Full rules (Beta, rev. 3)',
  ]
  face(doc, FONT_SANS, 'normal', 10, [206, 213, 222])
  items.forEach((key, i) => doc.text(T(lang, key), 60, 234 + i * 16, { maxWidth: pageW - 110 }))
  face(doc, FONT_SANS, 'bold', 12, CYAN)
  doc.text(T(lang, 'Printing'), 52, 332)
  const print = [
    '- Scale 100%. Turn off “Fit to page” — otherwise figures will not match the field.',
    '- Paper. Rules and cards — plain A4. Fields and figures — cardstock 200–250 g/m² if available.',
    '• One figure set. The Cut-Out Figures section contains one complete set of 27 tokens. Print the reference sheet for drawing and the cut-out sheet for playing.',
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

interface KitSection {
  title: string
  bullets?: string[]
  paragraphs?: string[]
}

const KIT_RULES_2: KitSection[] = [
  { title: 'Container and coordinates', bullets: [
    '• Container size: 15 columns × 11 rows.',
    '• Axes: horizontal 0–14 (left to right), vertical A–K (bottom to top, A is the bottom row, K is the top).',
    '• The container entry is on the left, cell A0 (bottom-left corner). All cargo enters through this cell.',
  ] },
  { title: 'Cargo figures', bullets: [
    '• 27 figures in total, each with a fixed shape and one or two reference dots.',
    '• Rotations are allowed: 0°, 90°, 180°, 270°. Mirroring is forbidden.',
  ] },
  { title: 'How a turn works', bullets: [
    '• Your opponent names a figure number.',
    '• You place the figure in your container, respecting support and return-path rules.',
    '• You record the reference-dot coordinates and report them to your opponent.',
  ] },
  { title: 'Load notation', paragraphs: [
    '[figure number][dot 1][dot 2] — a coordinate is a row letter (A–K) and a column number (0–14).',
  ] },
  { title: 'Support and overhang', bullets: [
    '• A figure must rest on the container floor or on already placed figures — it may not float.',
    '• Overhang of more than 50% of a figure\'s footprint without extra support is not allowed.',
  ], paragraphs: [
    'Fair play exception: if the opponent agrees that a specific overhang is harmless, the placement is fixed as is without applying the 50% rule. If no agreement is reached, the requesting player may insist on repositioning under the standard rule.',
  ] },
  { title: 'Steps and passability', bullets: [
    '• Steps up to 3 cells inclusive are passable without restrictions.',
    '• Steps of 4 cells and higher are allowed — this is not a violation, but they temporarily block further cargo movement through them (cannot be stepped over or bypassed).',
  ] },
]

const KIT_RULES_3: KitSection[] = [
  { title: 'Return path and movement', bullets: [
    '• After placing a figure, a return path from the placement to exit A0 must exist — otherwise the move is illegal.',
    '• Already placed figures may not be moved or rearranged.',
  ] },
  { title: 'Rows, columns and score', bullets: [
    '• A row or column counts as closed only when all its cells are filled with cargo without gaps.',
    '• Gaps caused by uneven loading that are permanently inaccessible do not count: they make closing that row or column impossible rather than the opposite. Such a row/column is not counted as closed even if all other cells are occupied.',
    '• Both rows and columns count towards the game score — any combination.',
  ] },
  { title: 'No immediate repeat', paragraphs: [
    'A player may not request the same cargo the opponent requested last — protection against a dumb repeat move.',
  ] },
  { title: 'End of the game', bullets: [
    '• A player closes at least 5 rows and/or columns in total on their move — the game ends immediately. The score is the actual number of closed rows/columns for each player at that moment; it need not be exactly 5:X — e.g. 8:1, 7:3, 5:2.',
    '• A player cannot place a figure within the container boundaries — they lose. The loser keeps their actual closed rows/columns; the winner gets a fixed 5. The final score is always one of 5:0, 5:1, 5:2, 5:3, 5:4.',
    '• Both players have placed all 27 figures (cargo is exhausted for both) — compare actually closed rows/columns; more wins.',
    '• Voluntary surrender — the surrenderer keeps their actual closed rows/columns; the winner gets a fixed 5 (same principle as when unable to move).',
  ] },
]

const KIT_CAN_CANNOT: [string, string][] = [
  ['Rotate figures 0°, 90°, 180°, 270°', 'Mirror (flip) figures'],
  ['Place a figure on the floor or on other figures', 'Leave a figure unsupported (overhang >50% without fair play)'],
  ['Create steps of any height, including 4+ cells', 'Move already placed figures'],
  ['Close rows and columns in any order', 'Continue loading if the return path to A0 is blocked'],
  ['Request any other available cargo from the set', 'Request the same cargo the opponent requested last'],
]

const KIT_CONTENTS: [string, string, string][] = [
  ['1×', 'Playing field 15×11 Beginner', 'p. 6'],
  ['1×', 'Playing field 15×10 Standard', 'p. 7'],
  ['1×', 'Figure reference (27 figures, dots and numbers)', 'p. 8'],
  ['1×', 'Cut-Out Figures (27 tokens)', 'pp. 9–12'],
  ['1×', 'Player card (brief rules)', 'p. 5'],
  ['1×', 'Full rules (Beta, rev. 3)', 'pp. 2–4'],
]

function kitChrome(doc: jsPDF, lang: Lang, page: number, title?: string): void {
  const [w, h] = PORTRAIT
  face(doc, FONT_SANS, 'bold', 46, WASH)
  doc.text('PUZZLESTOW', w / 2, h / 2, { angle: 42, align: 'center' })
  doc.setFillColor(...CYAN)
  doc.rect(0, 0, 105, 6, 'F')
  doc.setFillColor(...BLUE)
  doc.rect(105, 0, w - 105, 6, 'F')
  if (title) {
    face(doc, FONT_SANS, 'bold', 22, GRAPHITE)
    doc.text(T(lang, title), 56, 55)
  }
  face(doc, FONT_SANS, 'normal', 8, STEEL)
  doc.text(`PuzzleStow — Print & Play ${page}`, 40, h - 16)
  doc.text(String(page), w - 40, h - 16, { align: 'right' })
}

function kitLines(doc: jsPDF, lang: Lang, keys: string[], x: number, y: number, width: number, size = 8.5, gap = 10, color: RGB = GRAPHITE): number {
  face(doc, FONT_SANS, 'normal', size, color)
  let cy = y
  for (const key of keys) {
    const lines = doc.splitTextToSize(T(lang, key), width) as string[]
    doc.text(lines, x, cy)
    cy += gap * Math.max(1, lines.length) + 2
  }
  return cy
}

function kitSection(doc: jsPDF, lang: Lang, section: KitSection, y: number, width: number): number {
  face(doc, FONT_SANS, 'bold', 11, BLUE)
  doc.text(T(lang, section.title), 56, y)
  let cy = kitLines(doc, lang, section.bullets ?? [], 56, y + 15, width, 8.5, 10)
  cy = kitLines(doc, lang, section.paragraphs ?? [], 56, cy + 2, width, 8.5, 10)
  return cy + 8
}

function kitMonoBox(doc: jsPDF, text: string, captionKey: string, lang: Lang, y: number): number {
  doc.setFillColor(...WASH)
  doc.rect(56, y - 10, 483, 22, 'F')
  face(doc, FONT_MONO, 'bold', 10, GRAPHITE)
  doc.text(text, 62, y)
  face(doc, FONT_SANS, 'normal', 8, STEEL)
  doc.text(T(lang, captionKey), 62, y + 22)
  return y + 32
}

function drawKitRulesPage2(doc: jsPDF, lang: Lang): void {
  kitChrome(doc, lang, 2, 'Rules of the Game')
  face(doc, FONT_SANS, 'normal', 10, BLUE)
  doc.text(T(lang, 'PuzzleStow — Beta, rev. 3 (print version)'), 56, 75)
  let y = kitLines(doc, lang, [
    'PuzzleStow is a strategy game about placing cargo in a container. Each turn your opponent chooses which cargo you must load. The goal is to close rows while keeping the container passable and blocking your opponent.',
  ], 56, 98, 483, 9, 11) + 8
  for (const section of KIT_RULES_2.slice(0, 4)) y = kitSection(doc, lang, section, y, 483)
  y = kitMonoBox(doc, '10A12C14', '— figure #10, dots at A12 and C14.', lang, y) + 2
  y = kitMonoBox(doc, '16B11', '— figure #16 (symmetric), centre at B11 — one dot is enough.', lang, y) + 2
  for (const section of KIT_RULES_2.slice(4)) y = kitSection(doc, lang, section, y, 483)
}

function drawCanCannotTable(doc: jsPDF, lang: Lang, y: number): number {
  const colW = 241.5
  const rowH = 25
  doc.setFillColor(...CYAN)
  doc.rect(56, y, colW, 20, 'F')
  doc.setFillColor(...RED)
  doc.rect(56 + colW, y, colW, 20, 'F')
  face(doc, FONT_SANS, 'bold', 9, [255, 255, 255])
  doc.text(T(lang, 'CAN'), 62, y + 14)
  doc.text(T(lang, 'CANNOT'), 62 + colW, y + 14)
  KIT_CAN_CANNOT.forEach(([can, cannot], i) => {
    const ry = y + 20 + i * rowH
    doc.setDrawColor(...STEEL)
    doc.setLineWidth(0.4)
    doc.rect(56, ry, colW * 2, rowH)
    doc.line(56 + colW, ry, 56 + colW, ry + rowH)
    face(doc, FONT_SANS, 'normal', 7.5, GRAPHITE)
    doc.text(doc.splitTextToSize(T(lang, can), colW - 12), 62, ry + 10)
    doc.text(doc.splitTextToSize(T(lang, cannot), colW - 12), 62 + colW, ry + 10)
  })
  return y + 20 + KIT_CAN_CANNOT.length * rowH
}

function drawKitRulesPage3(doc: jsPDF, lang: Lang): void {
  kitChrome(doc, lang, 3)
  let y = kitLines(doc, lang, [
    '• The situation may change later: later figures can level the heights and restore passability.',
  ], 56, 88, 483, 8.5, 10) + 6
  for (const section of KIT_RULES_3.slice(0, 3)) y = kitSection(doc, lang, section, y, 483)
  face(doc, FONT_SANS, 'bold', 12, BLUE)
  doc.text(T(lang, 'What you can and cannot do'), 56, y)
  y = drawCanCannotTable(doc, lang, y + 12)
  for (const section of KIT_RULES_3.slice(3)) y = kitSection(doc, lang, section, y + 8, 483)
}

function drawContentsTable(doc: jsPDF, lang: Lang, y: number): number {
  face(doc, FONT_SANS, 'bold', 14, BLUE)
  doc.text(T(lang, 'Set contents'), 56, y)
  const cols = [56, 104, 470, 539]
  const rowH = 22
  doc.setFillColor(...BLUE)
  doc.rect(56, y + 10, 483, 18, 'F')
  face(doc, FONT_SANS, 'bold', 8, [255, 255, 255])
  doc.text(T(lang, 'Qty'), cols[0] + 5, y + 23)
  doc.text(T(lang, 'Component'), cols[1] + 5, y + 23)
  doc.text(T(lang, 'Where'), cols[2] + 5, y + 23)
  KIT_CONTENTS.forEach(([qty, component, where], i) => {
    const ry = y + 28 + i * rowH
    doc.setDrawColor(...STEEL)
    doc.setLineWidth(0.4)
    doc.rect(56, ry, 483, rowH)
    face(doc, FONT_SANS, 'normal', 7.5, GRAPHITE)
    doc.text(qty, cols[0] + 5, ry + 14)
    doc.text(T(lang, component), cols[1] + 5, ry + 14)
    doc.text(T(lang, where), cols[2] + 5, ry + 14)
  })
  return y + 28 + KIT_CONTENTS.length * rowH
}

function drawKitRulesPage4(doc: jsPDF, lang: Lang): number {
  kitChrome(doc, lang, 4)
  let y = kitLines(doc, lang, ['• Refusal to play / other rule violations — technical defeat 0:5.'], 56, 88, 483, 8.5, 10) + 6
  y = kitSection(doc, lang, { title: 'Tips', paragraphs: [
    'Steps of 4+ cells are not a mistake but a strategic choice: they temporarily reduce the number of available placements and may cause a loss if passability is never restored. Track your opponent\'s last request and force them to narrow the passages towards the end of the game.',
  ] }, y, 483) + 4
  y = drawContentsTable(doc, lang, y) + 8
  kitLines(doc, lang, ['Rule versions: Alpha (short, MVP) → Beta rev. 3 (this version) → Release Candidate → Final (official tournament and qualification rules).'], 56, y, 483, 7.5, 9)
  return y + 26
}

function drawKitPlayerCardSheet(doc: jsPDF, lang: Lang): void {
  const [w] = PORTRAIT
  kitChrome(doc, lang, 5)
  drawKitPlayerCard(doc, lang, 50, 82, w - 100, 660)
}

const TURN_KEYS = [
  '1. The opponent names a figure (1–27).',
  '2. Place it in your container (support, overhang ≤50% without fair play, return path to A0).',
  '3. Report the reference coordinates to the opponent.',
  '4. Name any figure except the one the opponent just requested.',
]

const CARD_QUICK: [string, string][] = [
  ['Rotate 0/90/180/270°', 'Mirror a figure'],
  ['Create steps 4+ cells', 'Move a placed figure'],
  ['Request any other cargo', 'Repeat the opponent\'s request'],
]

function drawKitPlayerCard(doc: jsPDF, lang: Lang, x: number, y: number, w: number, h: number): void {
  doc.setFillColor(...GRAPHITE)
  doc.roundedRect(x, y, w, h, 4, 4, 'F')
  doc.setFillColor(...BLUE)
  doc.roundedRect(x, y, w, 30, 4, 4, 'F')
  face(doc, FONT_SANS, 'bold', 11, [245, 247, 250])
  doc.text(T(lang, 'PUZZLESTOW — PLAYER CARD'), x + 12, y + 20)
  face(doc, FONT_SANS, 'bold', 10, CYAN)
  doc.text(T(lang, 'Turn order'), x + 12, y + 52)
  const cy = drawTurnLines(doc, lang, x, w, y + 68)
  drawKitCardBody(doc, lang, x, cy + 8, w, y + h)
}

function drawCompactPlayerCard(doc: jsPDF, lang: Lang, x: number, y: number, w: number, h: number): void {
  doc.setFillColor(...GRAPHITE)
  doc.roundedRect(x, y, w, h, 4, 4, 'F')
  doc.setFillColor(...BLUE)
  doc.roundedRect(x, y, w, 26, 4, 4, 'F')
  face(doc, FONT_SANS, 'bold', 10, [245, 247, 250])
  doc.text(T(lang, 'PUZZLESTOW — PLAYER CARD'), x + 10, y + 18)
  face(doc, FONT_SANS, 'bold', 9, CYAN)
  doc.text(T(lang, 'Turn order'), x + 10, y + 42)
  const cy = kitLines(doc, lang, TURN_KEYS, x + 10, y + 55, w - 20, 7.5, 9, [206, 213, 222])
  face(doc, FONT_SANS, 'bold', 9, CYAN)
  doc.text(T(lang, 'Notation format'), x + 10, cy + 6)
  face(doc, FONT_MONO, 'normal', 8, [206, 213, 222])
  doc.text(T(lang, '[figure][dot1][dot2] → 10A12C14'), x + 10, cy + 20)
  drawTracker(doc, x + 10, y + h - 20)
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

function drawKitCardBody(doc: jsPDF, lang: Lang, x: number, y: number, w: number, bottom: number): void {
  let cy = drawCardFormat(doc, lang, x, y, w)
  cy = drawCardQuick(doc, lang, x, cy + 8, w)
  cy = drawCardScoring(doc, lang, x, cy + 8, w)
  if (cy + 30 < bottom) drawTracker(doc, x + 12, cy + 16)
}

function drawCardFormat(doc: jsPDF, lang: Lang, x: number, y: number, w: number): number {
  face(doc, FONT_SANS, 'bold', 10, CYAN)
  doc.text(T(lang, 'Notation format'), x + 12, y)
  face(doc, FONT_MONO, 'normal', 9, [206, 213, 222])
  doc.text(T(lang, '[figure][dot1][dot2] → 10A12C14'), x + 12, y + 16)
  void w
  return y + 34
}

function drawCardQuick(doc: jsPDF, lang: Lang, x: number, y: number, w: number): number {
  face(doc, FONT_SANS, 'bold', 10, CYAN)
  doc.text(T(lang, 'Quick sheet'), x + 12, y)
  face(doc, FONT_SANS, 'bold', 8, CYAN)
  doc.text(T(lang, 'CAN'), x + 12, y + 15)
  doc.text(T(lang, 'CANNOT'), x + w / 2, y + 15)
  face(doc, FONT_SANS, 'normal', 8, [206, 213, 222])
  CARD_QUICK.forEach(([can, cannot], i) => {
    doc.text(T(lang, can), x + 12, y + 27 + i * 12)
    doc.text(T(lang, cannot), x + w / 2, y + 27 + i * 12)
  })
  return y + 27 + CARD_QUICK.length * 12
}

function drawCardScoring(doc: jsPDF, lang: Lang, x: number, y: number, w: number): number {
  face(doc, FONT_SANS, 'bold', 10, CYAN)
  doc.text(T(lang, 'Scoring'), x + 12, y)
  face(doc, FONT_SANS, 'normal', 8.5, [206, 213, 222])
  const lines = doc.splitTextToSize(T(lang,
    'Closing 5+ rows/columns: your actual score (may exceed 5). Opponent stuck, surrendered or violated rules: you get 5, they keep their actual closures. Both out of figures: compare actual closures.'), w - 24) as string[]
  doc.text(lines, x + 12, y + 15)
  return y + 15 + lines.length * 10
}

function drawTracker(doc: jsPDF, x: number, y: number): void {
  doc.setDrawColor(...CYAN)
  doc.setLineWidth(0.8)
  for (let i = 0; i < 5; i++) doc.rect(x + i * 15, y, 12, 12)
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

function drawContainerSheet(doc: jsPDF, lang: Lang, rows: number, showJK: boolean, pageW: number, pageH: number, top: number): void {
  doc.setFillColor(...CYAN)
  doc.rect(0, 0, 105, 6, 'F')
  doc.setFillColor(...BLUE)
  doc.rect(105, 0, pageW - 105, 6, 'F')
  face(doc, FONT_SANS, 'bold', 14, GRAPHITE)
  doc.text(`PUZZLESTOW — ${containerName(rows)}`, 40, 22)
  face(doc, FONT_SANS, 'normal', 8, STEEL)
  doc.text(T(lang, '1 cell = 16 mm · print 100% — fit to page OFF'), 40, 36)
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
export async function exportContainerTemplatePdf(lang: Lang, rows: 10 | 11, showJK: boolean): Promise<Result<true, string>> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' })
  registerPrintFonts(doc)
  drawPageFurniture(doc, ...LANDSCAPE, lang, 1)
  drawContainerSheet(doc, lang, rows, showJK, ...LANDSCAPE, containerTop(rows))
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
  drawKitRulesPage2(doc, lang)
  doc.addPage()
  drawKitRulesPage3(doc, lang)
  doc.addPage()
  const cardTop = drawKitRulesPage4(doc, lang)
  drawCompactPlayerCard(doc, lang, 56, cardTop, 483, Math.max(150, PORTRAIT[1] - cardTop - 30))
  doc.addPage()
  drawKitPlayerCardSheet(doc, lang)
  doc.addPage([...LANDSCAPE], 'landscape')
  drawPageFurniture(doc, ...LANDSCAPE, lang, 6)
  drawContainerSheet(doc, lang, 11, true, ...LANDSCAPE, containerTop(11))
  doc.addPage([...LANDSCAPE], 'landscape')
  drawPageFurniture(doc, ...LANDSCAPE, lang, 7)
  drawContainerSheet(doc, lang, 10, false, ...LANDSCAPE, containerTop(10))
  doc.addPage([...PORTRAIT], 'portrait')
  drawPageFurniture(doc, ...PORTRAIT, lang, 8)
  drawFigureReferenceSheet(doc, lang, 96)
  drawCutOutSet(doc, lang, T(lang, 'Cut-Out Figures — Player Set'), 9, true)
  return savePdf(doc, PACK_FILENAME)
}
