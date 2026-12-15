import { useLang } from '../lib/I18nContext'
import { C } from '../lib/palette'

// ── Rule highlight legend (right of the training container) ──────────────────
// The RULE HIGHLIGHTS buttons only toggle cell overlays; on a wide screen the
// decoding lives beside the board so the learner can read the colors while
// placing. Kept as one component so the home preview and the logged-in sandbox
// never drift apart (same colors, same threshold wording).
/** Shared RuleHighlightsLegend used by the extracted pages. */
export function RuleHighlightsLegend() {
  const { t } = useLang()
  const amber = '#ffaa00'
  const rows: { label: string; colors: string[]; text: string }[] = [
    { label: t('Support'), colors: [C.green, C.red], text: t('green — support below · red — hanging') },
    { label: t('Steps'), colors: [C.red], text: t('red — step over 3 cells (a wall)') },
    { label: t('Overhang'), colors: [amber], text: t('amber — empty cell under the piece') },
    { label: t('Return Path'), colors: [C.cyan, C.red], text: t('cyan — column shelf · red — wall') },
  ]
  return (
    <div style={{ border: `1px solid ${C.steelDim}30`, background: C.graphite2 }} className="p-4">
      <p style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: 10 }}>{t('HIGHLIGHT LEGEND')}</p>
      <div className="flex flex-col gap-2">
        {rows.map(row => (
          <div key={row.label} className="flex items-start gap-2">
            <span className="flex gap-1" style={{ marginTop: 3 }}>
              {row.colors.map(color => (
                <span key={color} style={{ display: 'inline-block', width: 8, height: 8, background: color, opacity: 0.9 }} />
              ))}
            </span>
            <span>
              <span style={{ color: C.deck, fontSize: 12 }}>{row.label}</span>
              <span style={{ color: C.steel, fontSize: 11, display: 'block', lineHeight: 1.4 }}>{row.text}</span>
            </span>
          </div>
        ))}
      </div>
      <p style={{ color: C.steelDim, fontSize: 11, lineHeight: 1.5, marginTop: 12, borderTop: `1px solid ${C.steelDim}20`, paddingTop: 10 }}>
        {t('Highlights are a guide, not a verdict; steps appear only when the height difference is 4 or more.')}
      </p>
    </div>
  )
}
