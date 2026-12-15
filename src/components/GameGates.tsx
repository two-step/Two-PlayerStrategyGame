import { type Page } from '../lib/page'
import { useLang } from '../lib/I18nContext'
import { C } from '../lib/palette'

// ── Gated preview — wraps a page for a signed-out visitor: the real page renders
// behind a blur, non-interactive (Sergey, 2026-09-08: "для гостей просто мёртвые
// страницы... чисто как скриншоты" -- dead, screenshot-style pages for guests), with a
// sign-in prompt on top. Logged-in visitors never see this -- see the page === 'sandbox'
// / page === 'practice' render branches in App().
// Signed-in but without the Novice badge: Practice AND Rated Play are locked
// until the Sandbox tutorial is finished (Sergey, 2026-12-03). Kept as a real
// page (not a blurred preview) — the player is a member, just not trained yet.
/** Shared NoviceGate used by the extracted pages. */
export function NoviceGate({ setPage, mode = 'practice' }: { setPage: (p: Page) => void; mode?: 'practice' | 'play' }) {
  const { t } = useLang()
  return (
    <div className="max-w-lg mx-auto px-4 py-20">
      {/* Sergey, 2026-12-03: a light overlay hint, not a full opaque wall — the page
          behind stays faintly visible, like the signed-in gate message. */}
      <div style={{ background: `${C.graphite2}d9`, border: `1px solid ${C.cyan}30`, padding: '28px 32px', textAlign: 'center', backdropFilter: 'blur(2px)', opacity: 0.94 }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', background: `${C.cyan}20`, border: `2px solid ${C.cyan}`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', fontSize: 28 }}>🏅</div>
        <h2 style={{ color: C.deck, fontSize: 24, fontWeight: 700, marginBottom: 12 }}>{t('Finish the Sandbox tutorial first')}</h2>
        <p style={{ color: C.steel, fontSize: 14, lineHeight: 1.7, marginBottom: 24 }}>
          {mode === 'play'
            ? t('Rated Play unlocks with the «Новичок» badge, awarded when you complete the 10-step tutorial.')
            : t('Practice unlocks with the «Новичок» badge, awarded when you complete the 10-step tutorial.')}
        </p>
        <button onClick={() => setPage('sandbox')} style={{ background: C.cyan, color: C.graphite, fontWeight: 700, fontSize: 14, padding: '12px 28px', border: 'none', cursor: 'pointer' }}>
          {t('Go to Sandbox tutorial')}
        </button>
      </div>
    </div>
  )
}

/** Shared GatedPreview used by the extracted pages. */
export function GatedPreview({ title, blurb, features, setPage, children }: { title: string; blurb: string; features: string[]; setPage: (p: Page) => void; children: React.ReactNode }) {
  const { t } = useLang()
  return (
    <div style={{ position: 'relative' }}>
      {/* Lighter than the old blur(3px)/75%-dim -- the real page underneath should still
          read as "this is what you'll get", not be an opaque mystery (Sergey, 2026-09-08:
          "кот в мешке" -- a cat in a bag). */}
      <div style={{ pointerEvents: 'none', userSelect: 'none', filter: 'blur(1.5px) saturate(0.75) brightness(0.9)' }}>
        {children}
      </div>
      {/* Fixed to the viewport, not to the whole page: a tall stacked mobile page used to
          push the sign-in card hundreds of pixels below the fold (2026-11-30). `margin:auto`
          keeps it reachable on short screens where the card is taller than the viewport. */}
      <div style={{ position: 'fixed', inset: 0, background: `${C.graphite}80`, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, overflowY: 'auto' }}>
        <div style={{ background: C.graphite2, border: `1px solid ${C.cyan}40`, padding: '28px 32px', maxWidth: 380, textAlign: 'center', boxShadow: `0 8px 32px ${C.graphite}c0`, margin: 'auto' }}>
          <p style={{ color: C.deck, fontSize: 18, fontWeight: 600, marginBottom: 8 }}>{title}</p>
          <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.5, marginBottom: 16 }}>{blurb}</p>
          <ul style={{ listStyle: 'none', textAlign: 'left', margin: '0 0 20px', padding: 0 }}>
            {features.map((f, i) => (
              <li key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', color: C.deck, fontSize: 12.5, lineHeight: 1.5, marginBottom: 6 }}>
                <span style={{ color: C.cyan, fontWeight: 700, flexShrink: 0 }}>✓</span>
                <span>{f}</span>
              </li>
            ))}
          </ul>
          <button onClick={() => setPage('auth')}
            style={{ background: C.blue, color: C.deck, fontWeight: 600, fontSize: 13, padding: '10px 22px', border: 'none', cursor: 'pointer', width: '100%' }}>
            {t('Sign In / Sign Up')}
          </button>
        </div>
      </div>
    </div>
  )
}
