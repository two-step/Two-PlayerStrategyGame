import { useState } from 'react'
import { useLang, type GeoSuggestion } from '../lib/I18nContext'
import { feedbackMailto } from '../lib/feedback'
import { C } from '../lib/palette'
import { FeedbackIcon, GridIcon, MusicIcon, UserIcon, LogoutIcon } from './SiteIcons'
import { type Page } from '../lib/page'
import { LANGS, type Lang } from '../lib/i18n'

export function SplashOverlay({ show }: { show: boolean }) {
  const { t } = useLang()
  if (!show) return null
  return (
    <div role="status" aria-live="polite" data-testid="splash"
      style={{ position: 'fixed', inset: 0, zIndex: 200, background: `${'#1C1F26'}e6`, backdropFilter: 'blur(3px)', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
        <div className="ps-splash-ring" style={{ width: 62, height: 62, border: '3px solid #1FA7A333', borderTopColor: '#1FA7A3', borderRadius: '50%' }} />
        <span style={{ color: '#A3A9B5', fontFamily: "'JetBrains Mono', monospace", fontSize: 11, letterSpacing: '0.16em' }}>{t('Loading PuzzleStow…')}</span>
      </div>
    </div>
  )
}

/**
 * Site-wide feedback entry point. Preconditions: none. Postconditions: clicking
 * opens the visitor's mail client addressed to support. Invariants: available in
 * production on every page (including Auth); no topic picker until the web form
 * exists; never covers the splash or a modal (z-index below both).
 */
export function FeedbackButton() {
  const { t } = useLang()
  return (
    <a data-testid="feedback-button" href={feedbackMailto(t('PuzzleStow feedback'))}
      aria-label={t('Send us feedback')} title={t('Send us feedback')}
      style={{ position: 'fixed', right: 18, bottom: 18, zIndex: 60, width: 46, height: 46, borderRadius: '50%', background: C.graphite2, border: `1px solid ${C.cyan}80`, color: C.cyan, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 4px 18px ${C.graphite}cc`, textDecoration: 'none' }}
      className="hover:brightness-125 transition-all">
      <FeedbackIcon />
    </a>
  )
}

// ── News ticker (TO_DO 29) ─────────────────────────────────────────────────
/** Height of the fixed news bar; AppShell pads the page by this when it shows. */
export const TICKER_HEIGHT = 28

/** NewsTicker — fixed bar under the nav, marquee of admin-entered news_items.
 *  Renders nothing when there are no active items (no stubs in MVP).
 *  Precondition: `items` comes from useActiveNews (public SELECT, is_active).
 *  Postcondition: nothing; purely presentational, all failures are upstream.
 *  Invariant: content is duplicated inside the track so the CSS loop is
 *  seamless; text is rendered as React children (never dangerouslySetInnerHTML).
 */
export function NewsTicker({ items }: { items: { id: string; message: string }[] }) {
  const { t } = useLang()
  if (items.length === 0) return null
  const content = items.map(i => i.message.trim()).filter(Boolean).join('   ◆   ')
  // Speed follows content length so the loop reads at a constant pace.
  const durationSec = Math.max(30, Math.round(content.length * 0.14))
  const style: React.CSSProperties = {
    position: 'fixed', top: 56, left: 0, right: 0, height: TICKER_HEIGHT,
    background: C.graphite2, borderBottom: `1px solid ${C.cyan}22`, zIndex: 40,
    overflow: 'hidden', display: 'flex', alignItems: 'center',
  }
  return (
    <div className="ps-ticker" style={style} aria-label={t('News')}>
      <div className="ps-ticker-track" style={{ '--ps-ticker-duration': `${durationSec}s` } as React.CSSProperties}>
        <span style={tickerTextStyle}>{content}   ◆   </span>
        <span style={tickerTextStyle} aria-hidden="true">{content}   ◆   </span>
      </div>
    </div>
  )
}

const tickerTextStyle: React.CSSProperties = {
  color: C.steel, fontFamily: "'JetBrains Mono', monospace", fontSize: 11,
  letterSpacing: '0.04em', whiteSpace: 'pre', flexShrink: 0,
}

// ── Nav ───────────────────────────────────────────────────────────────────────
export function Nav({ page, setPage, isLoggedIn, isAdmin, onSignOut, musicOn, onToggleMusic }: {
  page: Page; setPage: (p: Page) => void; isLoggedIn: boolean; isAdmin?: boolean; onSignOut: () => void
  musicOn: boolean; onToggleMusic: () => void
}) {
  const [open, setOpen] = useState(false)
  const { lang, setLang, t } = useLang()

  // Sergey, 2026-12-03: game modes stay as the tabs on the Home page — they were
  // never top-nav links. Only reference sections live in the navigation bar.
  const links: { label: string; p: Page }[] = [
    { label: t('Figures'), p: 'figures' },
    { label: t('Rules'), p: 'rules' },
    { label: t('Lore'), p: 'lore' },
    { label: t('Print & Play'), p: 'printplay' },
  ]

  return (
    <nav style={{ background: `${C.graphite}f0`, backdropFilter: 'blur(12px)', borderBottom: `1px solid ${C.cyan}22` }}
      className="fixed top-0 left-0 right-0 z-50">
      <div className="max-w-7xl mx-auto px-4 md:px-6 h-14 flex items-center justify-between gap-2">
        <button onClick={() => setPage('home')} className="flex items-center gap-2 shrink-0">
          <div style={{ background: C.cyan }} className="w-7 h-7 flex items-center justify-center">
            <GridIcon size={14} color={C.graphite} />
          </div>
          <span style={{ fontFamily: "'JetBrains Mono', monospace", color: C.deck, letterSpacing: '0.06em' }}
            className="text-sm font-medium hidden sm:block">PUZZLESTOW</span>
        </button>

        {/* Desktop links */}
        <div className="hidden md:flex items-center gap-6">
          {links.map(l => (
            <button key={l.p} onClick={() => setPage(l.p)}
              style={{ color: page === l.p ? C.cyan : C.steel }}
              className="ps-nav-link text-sm font-medium hover:text-white">{l.label}</button>
          ))}
        </div>

        {/* Desktop right */}
        <div className="hidden md:flex items-center gap-3">
          <div style={{ border: `1px solid ${C.steelDim}40` }} className="flex">
            {(Object.keys(LANGS) as Lang[]).map(l => (
              <button key={l} onClick={() => setLang(l)}
                style={{ color: lang === l ? C.graphite : C.steelDim, background: lang === l ? C.cyan : 'transparent', fontFamily: "'JetBrains Mono', monospace", fontSize: 10, padding: '4px 8px', transition: 'all 0.15s' }}>
                {l}
              </button>
            ))}
          </div>
          <button onClick={onToggleMusic} title={musicOn ? t('Music on') : t('Music off')}
            style={{ color: musicOn ? C.cyan : C.steelDim, transition: 'color 0.2s' }}
            className={musicOn ? 'animate-pulse' : ''}>
            <MusicIcon />
          </button>
          {import.meta.env.DEV && (
            <button onClick={() => setPage('devtest')} title="Dev/test environment (TO_DO item 6)"
              style={{ color: page === 'devtest' ? C.deck : C.green, background: page === 'devtest' ? C.green : `${C.green}22`, border: `1px solid ${C.green}88`, fontFamily: "'JetBrains Mono', monospace", fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', padding: '5px 10px' }}>
              ● TEST
            </button>
          )}
          {isLoggedIn ? (
            <>
              {isAdmin && (
                <button onClick={() => setPage('admin')}
                  style={{ color: page === 'admin' ? C.cyan : C.steel, border: `1px solid ${page === 'admin' ? C.cyan : C.steelDim}50`, fontSize: 13, padding: '4px 14px' }}
                  className="hover:text-deck hover:border-steel transition-all">Admin</button>
              )}
              <button onClick={() => setPage('profile')}
                style={{ color: page === 'profile' ? C.cyan : C.steel, border: `1px solid ${page === 'profile' ? C.cyan : C.steelDim}50`, fontSize: 13, padding: '4px 14px', display: 'flex', alignItems: 'center', gap: 6 }}
                className="hover:text-deck hover:border-steel transition-all">
                <UserIcon size={13} color={page === 'profile' ? C.cyan : C.steel} />
                {t('Profile')}
              </button>
              <button onClick={onSignOut} title={t('Sign out')} style={{ color: C.steelDim }}
                className="hover:text-deck transition-colors">
                <LogoutIcon size={16} />
              </button>
            </>
          ) : (
            <button onClick={() => setPage('auth')}
              style={{ color: C.steel, border: `1px solid ${C.steelDim}50`, fontSize: 13, padding: '4px 14px' }}
              className="hover:text-deck hover:border-steel transition-all">{t('Sign In')}</button>
          )}
          {isLoggedIn && (
            <button onClick={() => setPage('play')} style={{ background: C.blue, color: C.deck }}
              className="text-sm font-semibold px-4 py-1.5 hover:brightness-110 transition-all">{t('Play')}</button>
          )}
        </div>

        {/* Mobile right */}
        <div className="flex md:hidden items-center gap-2">
          <button onClick={onToggleMusic} style={{ color: musicOn ? C.cyan : C.steelDim }}
            className={musicOn ? 'animate-pulse' : ''}><MusicIcon /></button>
          <button onClick={() => setOpen(!open)} style={{ color: C.steel }}>
            <svg width={22} height={22} fill="none" stroke="currentColor" strokeWidth={1.5}>
              {open
                ? <><line x1={5} y1={5} x2={17} y2={17}/><line x1={17} y1={5} x2={5} y2={17}/></>
                : <><line x1={3} y1={7} x2={19} y2={7}/><line x1={3} y1={11} x2={19} y2={11}/><line x1={3} y1={15} x2={19} y2={15}/></>}
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <div style={{ borderTop: `1px solid ${C.cyan}22`, background: C.graphite2 }}
          className="md:hidden px-5 py-4 flex flex-col gap-4">
          {links.map(l => (
            <button key={l.p} onClick={() => { setPage(l.p); setOpen(false) }}
              style={{ color: page === l.p ? C.cyan : C.steel }}
              className="ps-nav-link text-sm font-medium text-left">{l.label}</button>
          ))}
          {import.meta.env.DEV && (
            <button onClick={() => { setPage('devtest'); setOpen(false) }}
              style={{ color: page === 'devtest' ? C.deck : C.green, background: page === 'devtest' ? C.green : `${C.green}22`, border: `1px solid ${C.green}88`, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, padding: '6px 10px', width: 'fit-content' }}
              className="text-sm text-left">● Dev/Test</button>
          )}
          {isLoggedIn ? (
            <>
              {isAdmin && (
                <button onClick={() => { setPage('admin'); setOpen(false) }} style={{ color: page === 'admin' ? C.cyan : C.steel }} className="text-sm font-medium text-left">{t('Admin')}</button>
              )}
              <button onClick={() => { setPage('profile'); setOpen(false) }} style={{ color: page === 'profile' ? C.cyan : C.steel, display: 'flex', alignItems: 'center', gap: 8 }} className="text-sm font-medium text-left">
                <UserIcon size={14} color={page === 'profile' ? C.cyan : C.steel} />
                {t('Profile')}
              </button>
              <button onClick={() => { onSignOut(); setOpen(false) }} style={{ color: C.steelDim, display: 'flex', alignItems: 'center', gap: 8 }} className="text-sm text-left">
                <LogoutIcon size={14} />
                {t('Sign out')}
              </button>
            </>
          ) : (
            <button onClick={() => { setPage('auth'); setOpen(false) }} style={{ color: C.steel }} className="text-sm font-medium text-left">{t('Sign In / Sign Up')}</button>
          )}
          <div className="flex items-center gap-3">
            {isLoggedIn && (
              <button onClick={() => { setPage('play'); setOpen(false) }}
                style={{ background: C.blue, color: C.deck }} className="text-sm font-semibold px-4 py-2">{t('Play')}</button>
            )}
            <div style={{ border: `1px solid ${C.steelDim}40` }} className="flex">
              {(Object.keys(LANGS) as Lang[]).map(l => (
                <button key={l} onClick={() => setLang(l)}
                  style={{ color: lang === l ? C.graphite : C.steelDim, background: lang === l ? C.cyan : 'transparent', fontFamily: "'JetBrains Mono', monospace", fontSize: 10, padding: '4px 8px' }}>{l}</button>
              ))}
            </div>
          </div>
        </div>
      )}
    </nav>
  )
}

// ── Language gate (TO_DO 28) ────────────────────────────────────────────────
// One-time question, raised by I18nProvider after IP country detection: the modal
// renders in the SUGGESTED language so the visitor reads exactly what they're offered.
const GEO_PROMPT_KEY: Record<Lang, string> = {
  EN: "Detected region: international. Switch viewing language to English?",
  RU: "Detected region: Russia. Switch viewing language to Russian?",
  BY: "Detected region: Belarus. Switch viewing language to Belarusian?",
}

export function LanguageGateModal({ suggestion }: { suggestion: GeoSuggestion }) {
  const { acceptGeoSuggestion, dismissGeoSuggestion } = useLang()
  return (
    <div style={{ position: 'fixed', inset: 0, background: `${C.graphite}cc`, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ background: C.graphite2, border: `1px solid ${C.cyan}40`, padding: '28px 32px', maxWidth: 420, textAlign: 'center', boxShadow: `0 8px 32px ${C.graphite}c0` }}>
        <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, letterSpacing: '0.14em', marginBottom: 12 }}>{useLang().t('Language')}</p>
        <p style={{ color: C.deck, fontSize: 15, lineHeight: 1.6, marginBottom: 20 }}>
          {useLang().t(GEO_PROMPT_KEY[suggestion.suggested])}
        </p>
        <div className="flex gap-3 justify-center">
          <button onClick={acceptGeoSuggestion}
            style={{ background: C.cyan, color: C.graphite, fontWeight: 600, fontSize: 13, padding: '10px 20px', border: 'none', cursor: 'pointer' }}>
            {useLang().t('Yes, switch')}
          </button>
          <button onClick={dismissGeoSuggestion}
            style={{ color: C.steel, border: `1px solid ${C.steelDim}60`, background: 'transparent', fontSize: 13, padding: '10px 20px', cursor: 'pointer' }}>
            {useLang().t('Keep current language')}
          </button>
        </div>
      </div>
    </div>
  )
}

