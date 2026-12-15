import { jsPDF } from 'jspdf'
import { type Figure, FIGURES } from '../lib/figures'
import { useLang } from '../lib/I18nContext'
import { C } from '../lib/palette'
import { ContainerGrid, FirstDotHint, FigurePreview } from '../components/GameBoard'

// ── Print & Play Page ─────────────────────────────────────────────────────────
// Client-side PDF exports for the three download buttons below (Sergey, 2026-09-10) —
// same jsPDF pattern already proven in exportGameReportPdf() (devtest page). Geometry
// mirrors ContainerGrid/FigurePreview: row 0 = top = last letter of ROW_LABELS, columns
// 0–14 labeled along the bottom, entry/exit always at bottom-left (row `rows-1`, col 0).
const PP_BLUE: [number, number, number] = [31, 79, 130]

const PP_CYAN: [number, number, number] = [31, 167, 163]

const PP_RED: [number, number, number] = [214, 69, 111]

const PP_GRAPHITE: [number, number, number] = [28, 31, 38]

const PP_STEEL: [number, number, number] = [120, 128, 143]

// Print&Play paper sheets (TO_DO 40): figures drawn on paper MUST carry their number —
// canonical footnote in Russian (Sergey's wording) plus the English instruction.
const CONTAINER_FIGURE_NOTE = 'Note: after drawing a placed figure in the container, write its figure number inside the shape.'

const CONTAINER_PAPER_FOOTNOTE = 'Наличие номера на фигурах при отрисовке обязательно.'

function drawContainerNote(doc: jsPDF, x: number, y: number, maxWidth: number) {
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(8.5)
  doc.setTextColor(...PP_STEEL)
  const lines = doc.splitTextToSize(CONTAINER_FIGURE_NOTE, maxWidth)
  doc.text(lines, x, y)
  // Separate canonical footnote (TO_DO 40) — Cyrillic renders fine in helvetica.
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...PP_GRAPHITE)
  doc.text(doc.splitTextToSize(CONTAINER_PAPER_FOOTNOTE, maxWidth), x, y + 12)
}

function drawContainerGridPdf(doc: jsPDF, x0: number, y0: number, cellPt: number, rows: number, showJKSeparator: boolean) {
  const COLS = 15
  const gridW = COLS * cellPt
  const gridH = rows * cellPt

  doc.setDrawColor(...PP_GRAPHITE)
  doc.setLineWidth(0.5)
  for (let c = 0; c <= COLS; c++) doc.line(x0 + c * cellPt, y0, x0 + c * cellPt, y0 + gridH)
  for (let r = 0; r <= rows; r++) doc.line(x0, y0 + r * cellPt, x0 + gridW, y0 + r * cellPt)
  doc.setLineWidth(1.1)
  doc.rect(x0, y0, gridW, gridH)

  // Entry/exit A0 — bottom-left cell, cyan per brand.
  const entryR = rows - 1
  doc.setDrawColor(...PP_CYAN)
  doc.setLineWidth(1.1)
  doc.rect(x0, y0 + entryR * cellPt, cellPt, cellPt, 'S')
  doc.setFillColor(...PP_CYAN)
  doc.circle(x0 + cellPt / 2, y0 + entryR * cellPt + cellPt / 2, Math.max(1.2, cellPt * 0.07), 'F')

  // J/K separator — dashed cyan line one cell below the top edge, 15×11 only (matches
  // ContainerGrid's showJKSeparator && rows === 11 line).
  if (showJKSeparator && rows === 11) {
    doc.setDrawColor(...PP_CYAN)
    doc.setLineWidth(1.3)
    doc.setLineDashPattern([3, 2], 0)
    doc.line(x0, y0 + cellPt, x0 + gridW, y0 + cellPt)
    doc.setLineDashPattern([], 0)
  }

  const ROW_LABELS_PP = 'ABCDEFGHIJK'
  doc.setFont('courier', 'bold')
  doc.setFontSize(Math.max(6, cellPt * 0.4))
  doc.setTextColor(...PP_STEEL)
  for (let r = 0; r < rows; r++) {
    doc.text(ROW_LABELS_PP[rows - 1 - r], x0 + gridW + 6, y0 + r * cellPt + cellPt / 2 + 3)
  }
  doc.setFontSize(Math.max(6, cellPt * 0.36))
  for (let c = 0; c < COLS; c++) {
    doc.text(String(c), x0 + c * cellPt + cellPt / 2, y0 + gridH + 12, { align: 'center' })
  }
}

function exportContainerTemplatePdf(rows: 10 | 11, showJKSeparator: boolean, name: string) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const margin = 40
  const pageW = doc.internal.pageSize.getWidth()

  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(...PP_BLUE)
  doc.text('PUZZLESTOW', margin, 50)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor(...PP_GRAPHITE)
  doc.text(`Print & Play — Container Template (${name})`, margin, 68)
  doc.setFontSize(9); doc.setTextColor(...PP_STEEL)
  doc.text('Columns 0–14 · rows lettered on the right · entry/exit at A0 (bottom-left, marked).', margin, 82)

  const cellPt = Math.min((pageW - 2 * margin) / 15, 28)
  drawContainerGridPdf(doc, margin, 108, cellPt, rows, showJKSeparator)

  const footerY = 108 + rows * cellPt + 30
  drawContainerNote(doc, margin, footerY - 14, pageW - 2 * margin)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...PP_STEEL)
  doc.text('PuzzleStow — Print & Play · puzzlestow.com', margin, footerY)

  doc.save(`PuzzleStow_Container_15x${rows}_${showJKSeparator ? 'Beginner' : 'Standard'}.pdf`)
}

function drawFigureCardPdf(doc: jsPDF, fig: Figure, x: number, y: number, cardSize: number) {
  const b = figureBounds(fig)
  const cellPt = Math.min(cardSize / Math.max(b.numR, b.numC), 15)
  const figW = b.numC * cellPt, figH = b.numR * cellPt
  const ox = x + (cardSize - figW) / 2
  const oy = y + (cardSize - figH) / 2
  drawFigureShapePdf(doc, fig, ox, oy, cellPt)
  doc.setFont('courier', 'normal')
  doc.setFontSize(6.5)
  doc.setTextColor(...PP_STEEL)
  doc.text(`${fig.label} — ${fig.name}`, x + cardSize / 2, y + cardSize + 9, { align: 'center', maxWidth: cardSize })
}

// Bounding box of a figure's own-local cells (TO_DO 40 helpers).
function figureBounds(fig: Figure) {
  const rowsArr = fig.cells.map(([r]) => r), colsArr = fig.cells.map(([, c]) => c)
  const numR = Math.max(...rowsArr) - Math.min(...rowsArr) + 1
  const numC = Math.max(...colsArr) - Math.min(...colsArr) + 1
  return { numR, numC }
}

// Figure body at an arbitrary position/scale: outline cells + reference dots + the
// figure number inside a non-dot cell (TO_DO 40 canon — number and dots travel with
// the shape in every official material). Cells are local [row, col] from the shape
// origin; (ox, oy) is where that origin lands on the page.
function drawFigureShapePdf(doc: jsPDF, fig: Figure, ox: number, oy: number, cellPt: number) {
  const cells = fig.cells
  doc.setDrawColor(...PP_CYAN)
  doc.setLineWidth(0.6)
  cells.forEach(([r, c]) => {
    doc.rect(ox + c * cellPt, oy + r * cellPt, cellPt, cellPt, 'S')
  })
  fig.dots.forEach((idx, dotIdx) => {
    const [r, c] = cells[idx]
    doc.setFillColor(...(dotIdx === 0 ? PP_RED : PP_CYAN))
    doc.circle(ox + c * cellPt + cellPt / 2, oy + r * cellPt + cellPt / 2, Math.max(0.8, cellPt * (dotIdx === 0 ? 0.14 : 0.12)), 'F')
  })
  const dotSet = new Set(fig.dots)
  let labelIdx = cells.findIndex((_, i) => !dotSet.has(i))
  if (labelIdx < 0) labelIdx = 0
  const [lr, lc] = cells[labelIdx]
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(Math.max(5.5, Math.min(cellPt * 0.55, 8)))
  doc.setTextColor(...PP_GRAPHITE)
  doc.text(String(fig.id), ox + lc * cellPt + cellPt / 2, oy + lr * cellPt + cellPt / 2 + 2, { align: 'center' })
}

function drawFigureReferenceSheet(doc: jsPDF, startY: number) {
  const margin = 40
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...PP_BLUE)
  doc.text('Figure Reference — All 27 Figures', margin, startY)
  // TO_DO 40: the reference sheet is an official printout — state the numbering canon on it.
  doc.setFont('helvetica', 'italic'); doc.setFontSize(8.5); doc.setTextColor(...PP_STEEL)
  doc.text('Every figure carries its number and reference dots on the shape. The red dot is dot 1 — the first point you place/click (left in the original figure). When drawing figures on paper, writing the figure number inside the shape is mandatory.', margin, startY + 14, { maxWidth: pageW - 2 * margin })

  const cols = 6
  const gap = 10
  const cardSize = (pageW - 2 * margin - (cols - 1) * gap) / cols
  const rowH = cardSize + 24
  let x = margin, y = startY + 40, col = 0

  FIGURES.forEach(fig => {
    if (y + cardSize + 20 > pageH - 40) {
      doc.addPage()
      y = 50
      x = margin
      col = 0
    }
    drawFigureCardPdf(doc, fig, x, y, cardSize)
    col++
    if (col >= cols) { col = 0; x = margin; y += rowH } else { x += cardSize + gap }
  })
}

// TO_DO 40 (Sergey): figures are used both drawn inside the container and as
// cut-out tokens. This sheet prints all 27 figures at the container template's cell
// scale (≈20 pt) with dashed cut lines; every token carries its number and reference
// dots, so it can be placed into a printed grid or read as notation directly.
function exportCutOutFiguresPdf() {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  drawCutOutFiguresSheet(doc, 40, doc.internal.pageSize.getWidth(), doc.internal.pageSize.getHeight())
  doc.save('PuzzleStow_CutOut_Figures.pdf')
}

// Paints the cut-out sheet (possibly several pages) into an existing document — used
// both standalone and as the last section of the Complete Pack.
function drawCutOutFiguresSheet(doc: jsPDF, margin: number, pageW: number, pageH: number) {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.setTextColor(...PP_BLUE)
  doc.text('PUZZLESTOW', margin, 50)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(12); doc.setTextColor(...PP_GRAPHITE)
  doc.text('Print & Play — Cut-Out Figures (all 27)', margin, 68)
  doc.setFont('helvetica', 'italic'); doc.setFontSize(9); doc.setTextColor(...PP_STEEL)
  doc.text('Cut along the dashed lines. Every token carries its figure number and reference dots (red = dot 1, placed first).', margin, 84)
  doc.text('Tokens are printed at the container cell scale — place them straight into the printed grids.', margin, 97)
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...PP_GRAPHITE)
  doc.text(CONTAINER_PAPER_FOOTNOTE, margin, 112)

  const cellPt = 20
  const cardSize = 4 * cellPt + 28
  const cols = 4
  const gap = 12
  const rowH = cardSize + 16
  let x = margin, y = 134, col = 0

  FIGURES.forEach(fig => {
    if (y + cardSize + 14 > pageH - 40) {
      doc.addPage()
      y = 50
      x = margin
      col = 0
    }
    drawCutOutCardPdf(doc, fig, x, y, cardSize, cellPt)
    col++
    if (col >= cols) { col = 0; x = margin; y += rowH } else { x += cardSize + gap }
  })
}

// One cut-out token: dashed cut border, figure centered at the given cell scale,
// catalogue label under the token.
function drawCutOutCardPdf(doc: jsPDF, fig: Figure, x: number, y: number, cardSize: number, cellPt: number) {
  const b = figureBounds(fig)
  const figW = b.numC * cellPt, figH = b.numR * cellPt
  doc.setDrawColor(...PP_GRAPHITE)
  doc.setLineWidth(0.5)
  doc.setLineDashPattern([2.5, 2.5], 0)
  doc.roundedRect(x, y, cardSize, cardSize, 3, 3, 'S')
  doc.setLineDashPattern([], 0)
  drawFigureShapePdf(doc, fig, x + (cardSize - figW) / 2, y + (cardSize - figH) / 2, cellPt)
  doc.setFont('courier', 'normal')
  doc.setFontSize(6.5)
  doc.setTextColor(...PP_STEEL)
  doc.text(`${fig.label} — ${fig.name}`, x + cardSize / 2, y + cardSize + 10, { align: 'center', maxWidth: cardSize })
}

function exportCompletePackPdf() {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const margin = 40
  const pageW = doc.internal.pageSize.getWidth()

  doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.setTextColor(...PP_BLUE)
  doc.text('PUZZLESTOW', margin, 55)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(13); doc.setTextColor(...PP_GRAPHITE)
  doc.text('Print & Play — Complete Pack', margin, 75)
  doc.setFont('helvetica', 'italic'); doc.setFontSize(11); doc.setTextColor(...PP_CYAN)
  doc.text('"All you need is a sheet of grid paper and a pen."', margin, 95)

  let y = 125
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...PP_GRAPHITE)
  doc.text('Rules Summary', margin, y)
  y += 20
  const rulesSummary: [string, string][] = [
    ['Support', 'No piece may float — every cell rests on row A or on an already-placed piece.'],
    ['Steps (max 3)', 'Height difference between adjacent columns must not exceed 3 cells.'],
    ['Overhang', 'More than half of a piece\u2019s contact footprint (support points plus the cells hanging beside them) may not hang unsupported on any one side \u2014 overhangs on opposite sides are measured separately; beyond the threshold the bilateral fair-play OK is required.'],
    ['Return Path', 'After placing a piece, a passable path back to exit A0 must remain open.'],
    ['Row/Column Closure', 'Win by closing 5 rows/columns combined, or by your opponent having no legal placement.'],
  ]
  doc.setFontSize(9.5)
  const rulesLabelW = 128
  rulesSummary.forEach(([title, text]) => {
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...PP_BLUE)
    doc.text(title + ':', margin, y)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...PP_GRAPHITE)
    const lines = doc.splitTextToSize(text, pageW - 2 * margin - rulesLabelW)
    doc.text(lines, margin + rulesLabelW, y)
    y += 13 * Math.max(1, lines.length) + 5
  })
  y += 8
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...PP_GRAPHITE)
  const notationLine = doc.splitTextToSize('Move notation: [figure number][row1][col1][row2][col2] — e.g. figure F10 to points A1 and C2 -> 10A1C2 (01 = 1)', pageW - 2 * margin)
  doc.text(notationLine, margin, y)

  doc.addPage()
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...PP_GRAPHITE)
  doc.text('Container Template — 15×10 Standard', margin, 50)
  drawContainerGridPdf(doc, margin, 78, Math.min((pageW - 2 * margin) / 15, 28), 10, false)
  drawContainerNote(doc, margin, 78 + 10 * Math.min((pageW - 2 * margin) / 15, 28) + 30, pageW - 2 * margin)

  doc.addPage()
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(...PP_GRAPHITE)
  doc.text('Container Template — 15×11 Beginner', margin, 50)
  drawContainerGridPdf(doc, margin, 78, Math.min((pageW - 2 * margin) / 15, 28), 11, true)
  drawContainerNote(doc, margin, 78 + 11 * Math.min((pageW - 2 * margin) / 15, 28) + 30, pageW - 2 * margin)

  doc.addPage()
  drawFigureReferenceSheet(doc, 50)

  // TO_DO 40: the pack carries the figures in both official uses — drawn (reference
  // sheet above) and cut-out (token sheet below).
  doc.addPage()
  drawCutOutFiguresSheet(doc, margin, pageW, doc.internal.pageSize.getHeight())

  doc.save('PuzzleStow_PrintPlay_Complete_Pack.pdf')
}

/** Render the printable materials and PDF download controls. */
export function PrintPlayPage() {
  const { t } = useLang()
  return (
    <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }}>
      <div className="max-w-5xl mx-auto px-4 md:px-6 py-14">
        <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">PRINT & PLAY</p>
        <h1 style={{ color: C.deck }} className="text-3xl font-bold mb-3">Play on Paper</h1>
        <p style={{ color: C.cyan, fontSize: 18, fontStyle: 'italic', marginBottom: 20 }}>&ldquo;All you need is a sheet of grid paper and a pen.&rdquo;</p>
        <p style={{ color: C.steel }} className="text-sm leading-relaxed mb-12 max-w-2xl">PuzzleStow can be played entirely without the app. Print two container grids, keep the figure table nearby, and play face-to-face or by correspondence.</p>

        {/* 3-step instructions */}
        <div className="grid sm:grid-cols-3 gap-5 mb-14">
          {[
            { step: '01', title: 'Draw two containers', desc: 'Each player draws their 15×10 grid on squared paper, labeling columns 0–14 along the bottom and rows A–J on the right. Mark A0 (bottom-left) as the entry point.' },
            { step: '02', title: 'Mark coordinates', desc: 'Agree on a move notation format — e.g. [figureId][col1][row1][col2][row2]. Record every move in writing so both players can verify the game state at any time.' },
            { step: '03', title: 'Keep the figure table nearby', desc: 'Print the 27-figure reference sheet (included in the PDF). Your opponent names a figure ID; you find it in the table and place it in your container.' },
          ].map(s => (
            <div key={s.step} style={{ border: `1px solid ${C.cyan}25`, background: C.graphite2, padding: 24 }}>
              <span style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 28, fontWeight: 700, display: 'block', marginBottom: 10 }}>{s.step}</span>
              <h3 style={{ color: C.deck, fontSize: 15, fontWeight: 600, marginBottom: 8 }}>{s.title}</h3>
              <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.7 }}>{s.desc}</p>
            </div>
          ))}
        </div>

        {/* Both container templates side by side */}
        <h2 style={{ color: C.deck }} className="text-xl font-semibold mb-6">{t('Container Templates')}</h2>
        <div className="grid md:grid-cols-2 gap-6 mb-12">
          {[
            { name: t('15×10 Standard'), label: t('COMPETITIVE'), color: C.cyan, desc: t('Used in all rated matches and practice sessions. Rows A–J (10 rows). The official container for qualification play.'), rows: 10 as const, sep: false, badge: t('Rated Play · Practice') },
            { name: t('15×11 Beginner'), label: t('TRAINING'), color: C.steel, desc: t('Includes the extra row K with the bold J/K separator line. Recommended while learning to stack. The line marks the competitive ceiling.'), rows: 11 as const, sep: true, badge: t('Sandbox · Learning') },
          ].map(tpl => (
            <div key={tpl.name} style={{ border: `1px solid ${tpl.color}30`, background: C.graphite2, padding: 20 }}>
              <div className="flex items-center justify-between mb-4">
                <div>
                  <span style={{ color: tpl.color, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, letterSpacing: '0.12em' }}>{tpl.label}</span>
                  <h3 style={{ color: C.deck, fontSize: 16, fontWeight: 600, marginTop: 3 }}>{tpl.name}</h3>
                </div>
                <span style={{ background: `${tpl.color}20`, color: tpl.color, fontSize: 10, padding: '3px 10px', fontFamily: "'JetBrains Mono',monospace" }}>{tpl.badge}</span>
              </div>
              <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6, marginBottom: 16 }}>{tpl.desc}</p>
              <div className="overflow-x-auto mb-4">
                <ContainerGrid filledCells={new Set()} cellSize={15} rows={tpl.rows} showJKSeparator={tpl.sep} />
              </div>
              <button onClick={() => exportContainerTemplatePdf(tpl.rows, tpl.sep, tpl.name)}
                style={{ background: tpl.color, color: tpl.color === C.steel ? C.graphite : C.graphite, fontWeight: 600, fontSize: 13, padding: '10px 20px', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', border: 'none' }}>
                <svg width={14} height={14} fill="none" stroke="currentColor" strokeWidth={2}><path d="M7 2v8M3 7l4 4 4-4M2 11h10v2H2z"/></svg>
                {t('Download PDF — {name}', { name: tpl.name })}
              </button>
            </div>
          ))}
        </div>

        {/* Figures reference */}
        <div style={{ border: `1px solid ${C.cyan}22`, background: C.graphite2, padding: 24 }}>
          <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em', marginBottom: 5 }}>{t('FIGURE REFERENCE')}</p>
          <h3 style={{ color: C.deck, fontSize: 16, fontWeight: 600, marginBottom: 16 }}>{t('All 27 Figures — Quick Reference Sheet')}</h3>
          <FirstDotHint style={{ marginTop: -8, marginBottom: 14 }} />
          <div className="grid grid-cols-5 sm:grid-cols-7 md:grid-cols-9 gap-2 mb-5">
            {FIGURES.map(fig => (
              <div key={fig.id} style={{ border: `1px solid ${C.cyan}18`, background: C.graphite, padding: 4 }} className="flex flex-col items-center gap-1">
                <FigurePreview cells={fig.cells} cardSize={44} color={C.cyan} dots={fig.dots} number={fig.id} />
                <span style={{ color: C.steelDim, fontSize: 8, fontFamily: "'JetBrains Mono',monospace" }}>{fig.label}</span>
                <span style={{ color: C.steelDim, fontSize: 7, textAlign: 'center', lineHeight: 1.3 }}>{fig.name}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <button onClick={exportCompletePackPdf}
              style={{ background: C.blue, color: C.deck, fontWeight: 600, fontSize: 13, padding: '10px 20px', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', border: 'none' }}>
              <svg width={14} height={14} fill="none" stroke="currentColor" strokeWidth={2}><path d="M7 2v8M3 7l4 4 4-4M2 11h10v2H2z"/></svg>
              {t('Download Complete Pack (Rules + Both Templates + Figures)')}
            </button>
            <button onClick={exportCutOutFiguresPdf}
              style={{ background: C.cyan, color: C.graphite, fontWeight: 600, fontSize: 13, padding: '10px 20px', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', border: 'none' }}>
              <svg width={14} height={14} fill="none" stroke="currentColor" strokeWidth={2}><path d="M7 2v8M3 7l4 4 4-4M2 11h10v2H2z"/></svg>
              {t('Download Cut-Out Figures (print, cut, play)')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
