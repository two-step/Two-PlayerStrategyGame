import { FIGURES } from '../lib/figures'
import { useLang } from '../lib/I18nContext'
import { C } from '../lib/palette'
import { exportCompletePackPdf, exportContainerTemplatePdf, exportCutOutFiguresPdf } from '../lib/printPlayPdf'
import { ContainerGrid, FirstDotHint, FigurePreview } from '../components/GameBoard'

// ── Print & Play Page ─────────────────────────────────────────────────────────
// TO_DO 40: PDF generation lives in src/lib/printPlayPdf.ts. It follows the
// Claude Design PrintPlay Kit layout (labels on top and both sides, A0 marked,
// 16 mm cells, two figure sets) with the app's localized strings, embedded
// Unicode Inter/JetBrains Mono fonts, copyrights, watermarks and clean text.
// Container orientation is canonical: row A at the bottom, entry at A0 bottom-left.

const DOWNLOAD_ICON = (
  <svg width={14} height={14} fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
    <path d="M7 2v8M3 7l4 4 4-4M2 11h10v2H2z" />
  </svg>
)

const STEPS = [
  {
    step: '01',
    title: 'Draw two containers',
    desc: 'Each player draws their 15×10 grid on squared paper, labeling columns 0–14 along the bottom and rows A–J on the right. Mark A0 (bottom-left) as the entry point.',
  },
  {
    step: '02',
    title: 'Mark coordinates',
    desc: 'Agree on a move notation format — e.g. [figureId][col1][row1][col2][row2]. Record every move in writing so both players can verify the game state at any time.',
  },
  {
    step: '03',
    title: 'Keep the figure table nearby',
    desc: 'Print the 27-figure reference sheet (included in the PDF). Your opponent names a figure ID; you find it in the table and place it in your container.',
  },
]

const TEMPLATES = [
  {
    name: '15×10 Standard', label: 'COMPETITIVE', color: C.cyan,
    desc: 'Used in all rated matches and practice sessions. Rows A–J (10 rows). The official container for qualification play.',
    rows: 10 as const, sep: false, badge: 'Rated Play · Practice',
  },
  {
    name: '15×11 Beginner', label: 'TRAINING', color: C.steel,
    desc: 'Includes the extra row K with the bold J/K separator line. Recommended while learning to stack. The line marks the competitive ceiling.',
    rows: 11 as const, sep: true, badge: 'Sandbox · Learning',
  },
]

const BUTTON_STYLE: React.CSSProperties = {
  fontWeight: 600, fontSize: 13, padding: '10px 20px', display: 'flex',
  alignItems: 'center', gap: 8, cursor: 'pointer', border: 'none',
}

function StepCard({ step, title, desc }: { step: string; title: string; desc: string }) {
  return (
    <div style={{ border: `1px solid ${C.cyan}25`, background: C.graphite2, padding: 24 }}>
      <span style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 28, fontWeight: 700, display: 'block', marginBottom: 10 }}>{step}</span>
      <h3 style={{ color: C.deck, fontSize: 15, fontWeight: 600, marginBottom: 8 }}>{title}</h3>
      <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.7 }}>{desc}</p>
    </div>
  )
}

function TemplateCard({ tpl, onDownload, downloadLabel }: { tpl: typeof TEMPLATES[number]; onDownload: () => void; downloadLabel: string }) {
  return (
    <div style={{ border: `1px solid ${tpl.color}30`, background: C.graphite2, padding: 20 }}>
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
      <button onClick={onDownload} style={{ ...BUTTON_STYLE, background: tpl.color, color: C.graphite }}>
        {DOWNLOAD_ICON}{downloadLabel}
      </button>
    </div>
  )
}

/** Render the printable materials and PDF download controls. */
export function PrintPlayPage() {
  const { t, lang } = useLang()
  const templates = TEMPLATES.map(tpl => ({ ...tpl, name: t(tpl.name), label: t(tpl.label), desc: t(tpl.desc), badge: t(tpl.badge) }))
  return (
    <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }}>
      <div className="max-w-5xl mx-auto px-4 md:px-6 py-14">
        <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">PRINT & PLAY</p>
        <h1 style={{ color: C.deck }} className="text-3xl font-bold mb-3">{t('Play on Paper')}</h1>
        <p style={{ color: C.cyan, fontSize: 18, fontStyle: 'italic', marginBottom: 20 }}>{t('“All you need is a sheet of grid paper and a pen.”')}</p>
        <p style={{ color: C.steel }} className="text-sm leading-relaxed mb-12 max-w-2xl">
          {t('PuzzleStow can be played entirely without the app. Print two container grids, keep the figure table nearby, and play face-to-face or by correspondence.')}
        </p>
        <div className="grid sm:grid-cols-3 gap-5 mb-14">
          {STEPS.map(s => <StepCard key={s.step} step={s.step} title={t(s.title)} desc={t(s.desc)} />)}
        </div>
        <h2 style={{ color: C.deck }} className="text-xl font-semibold mb-6">{t('Container Templates')}</h2>
        <div className="grid md:grid-cols-2 gap-6 mb-12">
          {templates.map(tpl => (
            <TemplateCard key={tpl.name} tpl={tpl}
              downloadLabel={t('Download PDF — {name}', { name: tpl.name })}
              onDownload={() => exportContainerTemplatePdf(lang, tpl.rows, tpl.sep, tpl.name)} />
          ))}
        </div>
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
            <button onClick={() => exportCompletePackPdf(lang)} style={{ ...BUTTON_STYLE, background: C.blue, color: C.deck }}>
              {DOWNLOAD_ICON}{t('Download Complete Pack (Rules + Both Templates + Figures)')}
            </button>
            <button onClick={() => exportCutOutFiguresPdf(lang)} style={{ ...BUTTON_STYLE, background: C.cyan, color: C.graphite }}>
              {DOWNLOAD_ICON}{t('Download Cut-Out Figures (print, cut, play)')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
