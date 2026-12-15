import { useState } from 'react'
import { type Figure, FIGURES } from '../lib/figures'
import { useLang } from '../lib/I18nContext'
import { getOrientations } from '../lib/figureGeometry'
import { C } from '../lib/palette'
import { FirstDotHint, FigurePreview } from '../components/GameBoard'

// ── Figures Page ──────────────────────────────────────────────────────────────
/** Render the canonical catalogue and selected figure orientations. */
export function FiguresPage() {
  const [selected, setSelected] = useState<Figure | null>(null)
  const [orientation, setOrientation] = useState(0)
  const { t } = useLang()
  const orientations = selected ? getOrientations(selected.cells) : []

  return (
    <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }}>
      <div className="max-w-7xl mx-auto px-4 md:px-6 py-14">
        <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">FIGURE CATALOG</p>
        <h1 style={{ color: C.deck }} className="text-3xl font-bold mb-3">{t('All 27 Figures')}</h1>
        <FirstDotHint style={{ marginTop: 0, marginBottom: 8 }} />
        <p style={{ color: C.steel }} className="text-sm mb-10 max-w-xl">{t('Sizes 1 to 7 cells. Figure #25 is the only 7-cell piece (Heptomino-H). Click any figure to see all valid orientations.')}</p>
        <div className="grid grid-cols-9 gap-2 mb-8">
          {FIGURES.map(fig => (
            <button key={fig.id} onClick={() => { setSelected(fig); setOrientation(0) }}
              style={{ border: `1px solid ${selected?.id === fig.id ? C.cyan : `${C.cyan}22`}`, background: selected?.id === fig.id ? `${C.cyan}18` : C.graphite2, transition: 'all 0.15s' }}
              className="aspect-square flex flex-col items-center justify-center gap-1 p-2 hover:border-cyan-400/60">
              <div className="flex-1 min-h-0 w-full flex items-center justify-center">
                <FigurePreview cells={fig.cells} cardSize={92} cellPx={19} responsive color={selected?.id === fig.id ? C.cyan : `${C.cyan}90`} dots={fig.dots} number={fig.id} />
              </div>
              <span style={{ color: selected?.id === fig.id ? C.cyan : C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 8 }}>{fig.label}</span>
            </button>
          ))}
        </div>
        {selected && (
          <div style={{ border: `1px solid ${C.cyan}30`, background: C.graphite2 }} className="p-6 md:p-8">
            <div className="grid md:grid-cols-2 gap-8">
              <div>
                <div className="flex items-center gap-4 mb-6">
                  <span style={{ background: C.cyan, color: C.graphite, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, fontWeight: 700 }} className="px-3 py-1">{selected.label}</span>
                  <h2 style={{ color: C.deck }} className="text-xl font-semibold">{selected.name}</h2>
                  <span style={{ color: C.steelDim, fontSize: 13 }}>{selected.size} {selected.size === 1 ? t('cell') : t('cells')}</span>
                </div>
                <div style={{ border: `1px solid ${C.cyan}22`, background: C.graphite, display: 'inline-block', padding: 20 }}>
                  <FigurePreview cells={selected.cells} cardSize={120} color={C.cyan} cellPx={20} dots={selected.dots} number={selected.id} />
                </div>
              </div>
              <div>
                <p style={{ color: C.steel, fontSize: 13, fontFamily: "'JetBrains Mono',monospace", letterSpacing: '0.1em', marginBottom: 14 }}>{t('ORIENTATIONS ({n} unique)', { n: orientations.length })}</p>
                <div className="flex flex-wrap gap-3">
                  {orientations.map((cells, i) => (
                    <button key={i} onClick={() => setOrientation(i)}
                      style={{ border: `1px solid ${orientation === i ? C.cyan : `${C.cyan}25`}`, background: orientation === i ? `${C.cyan}18` : C.graphite, transition: 'all 0.15s' }}
                      className="p-2 flex flex-col items-center gap-1">
                      <FigurePreview cells={cells} cardSize={72} color={orientation === i ? C.cyan : `${C.cyan}80`} cellPx={16} dots={selected.dots} number={selected.id} />
                      <span style={{ color: orientation === i ? C.cyan : C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 9 }}>{i * 90}°</span>
                    </button>
                  ))}
                </div>
                <div style={{ marginTop: 18, padding: '12px 16px', background: `${C.blue}18`, border: `1px solid ${C.blue}40` }}>
                  <p style={{ color: C.steelDim, fontSize: 11, fontFamily: "'JetBrains Mono',monospace", marginBottom: 6 }}>{t('BOUNDING BOX ({n}°)', { n: orientation * 90 })}</p>
                  {(() => {
                    const cells = orientations[orientation] || selected.cells
                    const r = cells.map(([row]) => row), c = cells.map(([, col]) => col)
                    return <span style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 14 }}>
                      {Math.max(...c) - Math.min(...c) + 1} × {Math.max(...r) - Math.min(...r) + 1}
                    </span>
                  })()}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
