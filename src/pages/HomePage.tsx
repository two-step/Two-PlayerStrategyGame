import { type Page } from '../lib/page'
import { useState } from 'react'
import { useLang } from '../lib/I18nContext'
import { C } from '../lib/palette'
import { ContainerGrid, FigurePreview, FirstDotHint } from '../components/GameBoard'
import { FIGURES } from '../lib/figures'
import { SupportIcon, StepsIcon, OverhangIcon, PathIcon, GridIcon } from '../components/SiteIcons'
import { TIERS } from '../lib/tiers'
import { feedbackMailto, SUPPORT_EMAIL } from '../lib/feedback'

const FAQ = [
  {
    q: 'Is PuzzleStow the same as Tetris?',
    a: "No. The only similarity is a rectangular container. PuzzleStow has 27 fixed figures (not 7), rows close in both horizontal and vertical directions, and — most importantly — your opponent chooses which figure you must place. At UnderLodar and Lodar tier there is no time pressure; from MidLod upward, timers and request limits apply (T=7/5/3 min, Li=1/2/3 requests per match).",
  },
  {
    q: 'Can I use AI hints during a rated match?',
    a: "Never. There is no AI move-advisor in rated play — not free, not as a premium feature. Your Lodar qualification reflects your actual thinking, not tool access. Practice and Sandbox modes offer an automated algorithmic engine opponent for unrated training only, and are visually distinct from rated play.",
  },
  {
    q: 'What is a Lodar qualification?',
    a: "Lodar levels (UnderLodar through ProfiLod) are earned through rated matches. They are a verifiable measure of strategic ability — not a reflection of playtime, purchases, or AI assistance. ProfiLod players are eligible for paid Judge and Consulting roles on PairSec.",
  },
  {
    q: 'How do I play without the app?',
    a: "Print two 15×10 container grids (labelled A–J / 0–14), keep the figure reference table nearby, and record moves in notation. The Print & Play page provides both the 15×10 and 15×11 PDF templates. All you need is a sheet of grid paper and a pen.",
  },
  {
    q: 'What is PairSec and how does it connect?',
    a: "PairSec is a platform for skilled workers. Your in-game loader persona ties directly to the \"Грузанём!\" service there. MidLod and above can convert qualification into performer status. Visit pair-sec.com for details.",
  },
  {
    q: 'How does the fair-play overhang exception work?',
    a: "By default, more than half of a piece's contact footprint may hang in the air. The footprint is the cells resting directly on the floor or on cargo below, plus the cells hanging beside them — cells stacked on the piece itself are not support points. Each side of the support is judged separately: the same overhang on the left and on the right is two loads pushing from different sides, so it stays legal. When one side exceeds the threshold, both players must explicitly confirm via an in-game bilateral modal before the exception is applied. It is never automatic, never one-sided.",
  },
]

// ── Hero state ────────────────────────────────────────────────────────────────
function buildHeroCells() {
  // Part F: entry (col 0) must stay low and unremarkable — no teaching scenario at A0.
  const s = new Set<string>()
  for (let c = 0; c < 15; c++) s.add(`10,${c}`)
  for (let c = 6; c <= 13; c++) s.add(`9,${c}`)
  for (let c = 9; c <= 11; c++) s.add(`8,${c}`)
  return s
}

const HERO_CELLS = buildHeroCells()

const HERO_CLOSED = new Set([10])

// ── Home Page ─────────────────────────────────────────────────────────────────
/** Render the landing page and its navigation entry points. */
export function HomePage({ setPage, isLoggedIn, hasBadge }: { setPage: (p: Page) => void; isLoggedIn: boolean; hasBadge: boolean }) {
  const [faqOpen, setFaqOpen] = useState<number | null>(null)
  const [hoveredTier, setHoveredTier] = useState<number | null>(null)
  const { t } = useLang()
  const bpBg = {
    backgroundImage: `linear-gradient(rgba(31,167,163,0.05) 1px,transparent 1px),linear-gradient(90deg,rgba(31,167,163,0.05) 1px,transparent 1px)`,
    backgroundSize: '24px 24px',
  }

  return (
    <div style={{ background: C.graphite }}>
      {/* Hero */}
      <section style={{ ...bpBg, minHeight: '100vh', paddingTop: '3.5rem' }} className="relative flex items-center overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-16 w-full grid md:grid-cols-2 gap-10 items-center">
          <div className="min-w-0">
            {/* Part H: flex-wrap prevents overflow on mobile */}
            <div style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, letterSpacing: '0.12em' }}
              className="mb-6 flex items-center gap-2 flex-wrap">
              <span style={{ background: C.cyan }} className="inline-block w-5 h-px shrink-0" />
              <span className="break-words">{t('TWO-PLAYER STRATEGY · PERFECT INFORMATION')}</span>
            </div>
            <h1 style={{ color: C.deck, lineHeight: 1.1 }} className="text-3xl md:text-5xl font-bold mb-4">
              {t("You don't choose")}<br />
              <span style={{ color: C.cyan }}>{t('your cargo.')}</span><br />
              {t('Your opponent does.')}
            </h1>
            <p style={{ color: C.steel }} className="text-sm md:text-base leading-relaxed mb-8 max-w-md">
              {t('PuzzleStow is a strategy game of perfect information. 27 fixed figures, sizes 1 to 7 cells. A 15×10 container. Your opponent selects which piece you must place next.')}
            </p>
            {/* Sergey, 2026-12-03: the three game-mode tabs are always present,
                for guests and members alike. Access is explained INSIDE each page
                (sign-in gate / Novice gate), never by renaming or hiding a tab. */}
            <div role="tablist" aria-label={t('GAME MODES')} className="flex flex-wrap gap-2 mb-10">
              {([
                { label: t('Rated Play'), p: 'play' as Page },
                { label: t('Practice'), p: 'practice' as Page },
                { label: t('Sandbox'), p: 'sandbox' as Page },
              ]).map(mode => (
                <button key={mode.p} role="tab" aria-selected={false} onClick={() => setPage(mode.p)}
                  style={{ background: `${C.graphite2}cc`, border: `1px solid ${C.steelDim}80`, color: C.steel, fontWeight: 600 }}
                  className="px-5 py-3 text-sm hover:brightness-125 hover:text-deck transition-all">{mode.label}</button>
              ))}
            </div>
            <div style={{ borderLeft: `2px solid ${C.blue}`, paddingLeft: 14 }}>
              <p style={{ color: C.steelDim, fontSize: 11, fontFamily: "'JetBrains Mono',monospace", marginBottom: 4 }}>{t('SAMPLE MOVE NOTATION')}</p>
              <code style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 15 }}>07B9C10</code>
              <span style={{ color: C.steelDim, fontSize: 12 }} className="ml-3 hidden sm:inline">{t('figure 7, placed B9→C10')}</span>
            </div>
          </div>

          {/* Right: 15×11 hero container */}
          <div className="flex flex-col items-start md:items-end gap-3 min-w-0 w-full">
            <div style={{ border: `1px solid ${C.cyan}28`, padding: 12, background: C.graphite2 }} className="relative overflow-hidden max-w-full">
              <div style={{ position: 'absolute', top: 6, left: 10, fontFamily: "'JetBrains Mono',monospace", fontSize: 9, color: `${C.cyan}60`, letterSpacing: '0.1em' }}>
                CONTAINER 15×11 — {t('TRAINING VIEW')}
              </div>
              {/* Part H: overflow-x-auto wrapper for mobile; min-w-0 lets the grid track
                  shrink instead of being sized by the board's intrinsic 311px width. */}
              <div style={{ marginTop: 14 }} className="overflow-x-auto w-full min-w-0">
                <ContainerGrid filledCells={HERO_CELLS} closedRows={HERO_CLOSED} cellSize={19} rows={11} showJKSeparator={true} />
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs flex-wrap">
              <span className="flex items-center gap-1.5" style={{ color: C.green }}>
                <span style={{ background: C.green }} className="inline-block w-3 h-3" />{t('Row A closed')}
              </span>
              <span className="flex items-center gap-1.5" style={{ color: C.steel }}>
                <span style={{ background: `${C.blue}18`, border: `1.5px solid ${C.blue}` }} className="inline-block w-3 h-3" />{t('Placed')}
              </span>
              <span className="flex items-center gap-1.5" style={{ color: C.cyan }}>
                <span style={{ background: C.cyan }} className="inline-block w-2 h-2 rounded-full" />{t('Entry A0')}
              </span>
            </div>
            <div style={{ border: `1px solid ${C.cyan}28`, background: `${C.graphite2}cc`, padding: '8px 12px', maxWidth: 360, fontSize: 12, color: C.steelDim }}>
              <span style={{ color: C.cyan }}>— — —</span>
              {' '}{t("This extra row is yours while you're learning to stack. Once you've got it, you'll play on 15×10 like everyone else — and this line becomes the ceiling.")}
            </div>
            <div style={{ border: `1px solid ${C.blue}55`, padding: '7px 12px', background: `${C.blue}18` }}
              className="flex items-center gap-3 w-full">
              <span style={{ color: C.steelDim, fontSize: 10, fontFamily: "'JetBrains Mono',monospace" }}>{t('INCOMING')}</span>
              <FigurePreview cells={FIGURES[13].cells} cardSize={32} color={C.cyan} dots={FIGURES[13].dots} number={FIGURES[13].id} />
              <span style={{ color: C.cyan, fontSize: 11, fontFamily: "'JetBrains Mono',monospace" }}>{t('F14 — chosen by opponent')}</span>
              <span style={{ color: C.steelDim, fontSize: 10 }}>
                <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: C.red, marginRight: 5 }} />
                {t('Red dot = first point')}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Core Twist */}
      <section style={{ background: C.graphite2, borderTop: `1px solid ${C.cyan}18`, borderBottom: `1px solid ${C.cyan}18` }} className="py-14">
        <div className="max-w-5xl mx-auto px-4 md:px-6 text-center">
          <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-4">{t('WHAT MAKES IT DIFFERENT')}</p>
          <h2 style={{ color: C.deck, lineHeight: 1.2 }} className="text-2xl md:text-4xl font-bold mb-5">{t('Strategy. Geometry. Honest play.')}</h2>
          <p style={{ color: C.steel }} className="text-sm md:text-base max-w-2xl mx-auto leading-relaxed">
            {t('Most games let you choose your own moves. PuzzleStow inverts this — your opponent selects the piece that enters your container, and you must place it legally. Perfect information means both players see everything. No fog of war. No luck. Only geometry and foresight.')}
          </p>
        </div>
      </section>

      {/* Four Rules — Part G: 64px icons */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 md:px-6">
          <div className="mb-12">
            <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">{t('HOW IT WORKS')}</p>
            <h2 style={{ color: C.deck }} className="text-2xl font-semibold">{t('Four rules govern every move')}</h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              { rule: '01', name: t('Support'), color: C.cyan, Icon: SupportIcon,
                desc: t('No piece may float. It must rest on base row A or on an already-placed piece.') },
              { rule: '02', name: t('Steps'), color: C.blue, Icon: StepsIcon,
                desc: t('Height difference between adjacent columns must not exceed 3 cells.') },
              { rule: '03', name: t('Overhang'), color: '#7c9dbf', Icon: OverhangIcon,
                desc: t("More than half of a piece's contact footprint may not hang unsupported after placement. Each side of the support is judged separately — equal overhangs on opposite sides are legal. Beyond the threshold the bilateral fair-play exception is required.") },
              { rule: '04', name: t('Return Path'), color: C.green, Icon: PathIcon,
                desc: t('After placing a piece, a passable path back to exit A0 must remain open.') },
            ].map(({ rule, name, color, Icon, desc }) => (
              <div key={rule} style={{ border: `1px solid ${color}30`, background: C.graphite2 }} className="p-6 flex flex-col gap-4">
                <div className="flex items-start justify-between">
                  <span style={{ color, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{rule}</span>
                  <Icon size={64} color={color} />
                </div>
                <h3 style={{ color: C.deck }} className="text-lg font-semibold">{name}</h3>
                <p style={{ color: C.steel }} className="text-sm leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Figures Preview */}
      <section style={{ background: C.graphite2, borderTop: `1px solid ${C.cyan}18` }} className="py-20">
        <div className="max-w-7xl mx-auto px-4 md:px-6">
          <div className="flex items-end justify-between mb-10">
            <div>
              <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">{t('FIGURE CATALOG')}</p>
              <h2 style={{ color: C.deck }} className="text-2xl font-semibold">{t('27 distinct figures')}</h2>
              <p style={{ color: C.steel }} className="text-sm mt-1">{t('Sizes 1 to 7 cells — each with up to 4 orientations.')}</p>
              <FirstDotHint />
            </div>
            <button onClick={() => setPage('figures')}
              style={{ color: C.cyan, border: `1px solid ${C.cyan}40`, fontFamily: "'JetBrains Mono',monospace" }}
              className="hidden md:flex px-4 py-2 text-xs hover:bg-cyan-900/10 transition-all">{t('View all 27 →')}</button>
          </div>
          <div className="grid grid-cols-5 sm:grid-cols-7 md:grid-cols-9 gap-2">
            {FIGURES.slice(0, 18).map(fig => (
              <div key={fig.id} onClick={() => setPage('figures')}
                style={{ border: `1px solid ${C.cyan}22`, background: C.graphite, cursor: 'pointer' }}
                className="aspect-square flex flex-col items-center justify-center gap-1 hover:border-cyan-400/50 transition-all p-1">
                <FigurePreview cells={fig.cells} cardSize={48} color={C.cyan} dots={fig.dots} number={fig.id} />
                <span style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 8 }}>{fig.label}</span>
              </div>
            ))}
            <button onClick={() => setPage('figures')}
              style={{ border: `1px dashed ${C.blue}60`, background: `${C.blue}10` }}
              className="aspect-square flex flex-col items-center justify-center hover:bg-blue-900/20 transition-all">
              <span style={{ color: C.blue, fontSize: 18 }}>+9</span>
            </button>
          </div>
          <div className="mt-5 md:hidden">
            <button onClick={() => setPage('figures')} style={{ color: C.cyan, border: `1px solid ${C.cyan}40` }} className="px-4 py-2 text-xs">{t('View all 27 →')}</button>
          </div>
        </div>
      </section>

      {/* Qualification */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 md:px-6">
          <div className="mb-10">
            <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">{t('QUALIFICATION')}</p>
            <h2 style={{ color: C.deck }} className="text-2xl font-semibold">{t('The Lodar Path')}</h2>
            <p style={{ color: C.steel }} className="text-sm mt-2 max-w-xl">{t('Seven tiers of verified ability, earned through rated play alone. No shortcuts, no purchases, no hint engines.')}</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {TIERS.map(tier => (
              <div key={tier.id} onMouseEnter={() => setHoveredTier(tier.id)} onMouseLeave={() => setHoveredTier(null)}
                style={{ border: `1px solid ${hoveredTier === tier.id ? tier.color : `${tier.color}30`}`, background: hoveredTier === tier.id ? `${tier.color}12` : C.graphite2, transition: 'all 0.2s' }}
                className="p-4">
                <div style={{ background: tier.color, width: 28, height: 28, marginBottom: 10 }} className="flex items-center justify-center">
                  <span style={{ color: C.graphite, fontSize: 9, fontWeight: 700, fontFamily: "'JetBrains Mono',monospace" }}>{tier.abbr}</span>
                </div>
                <p style={{ color: tier.color, fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{tier.name}</p>
                <p style={{ color: C.steelDim, fontSize: 11, lineHeight: 1.5 }}>{t(tier.desc)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* No AI move-advisor — exact wording preserved */}
      <section style={{ background: C.graphite2, borderTop: `1px solid ${C.cyan}18`, borderBottom: `1px solid ${C.cyan}18` }} className="py-20">
        <div className="max-w-4xl mx-auto px-4 md:px-6">
          <div style={{ borderLeft: `3px solid ${C.cyan}`, paddingLeft: 24 }}>
            <blockquote style={{ color: C.deck, lineHeight: 1.3 }} className="text-xl md:text-3xl font-semibold mb-5">
              &ldquo;{t('Qualification is your real level of thinking —')}<br />
              <span style={{ color: C.cyan }}>{t('not access to a hint.')}&rdquo;</span>
            </blockquote>
            <p style={{ color: C.steel }} className="text-sm md:text-base leading-relaxed mb-4 max-w-2xl">
              {t('There is no AI move-advisor in rated play. Not free. Not premium. Not ever. Practice and Sandbox modes offer a built-in algorithmic engine opponent for unrated training only, and are clearly separated from the rated experience at all times.')}
            </p>
            <p style={{ color: C.steelDim, fontSize: 13 }}>{t('If you come from chess or Go and are tired of engine-assisted ratings, PuzzleStow is built for you.')}</p>
          </div>
        </div>
      </section>

      {/* Game Modes — Part B: "AI" → "built-in engine opponent" */}
      <section className="py-20">
        <div className="max-w-7xl mx-auto px-4 md:px-6">
          <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">{t('GAME MODES')}</p>
          <h2 style={{ color: C.deck }} className="text-2xl font-semibold mb-8">{t('Three ways to play')}</h2>
          <div className="grid sm:grid-cols-3 gap-6">
            {[
              { name: t('Rated Play'), tag: t('TOURNAMENT'), color: C.cyan, border: C.cyan, badge: t('Affects rating'), badgeColor: C.cyan,
                desc: t('Two players on a 15×10 container (rows A–J). Your opponent picks your piece. Server-confirmed rules. Results affect your Lodar qualification.'),
                containerLabel: '15×10', page: 'play' as Page },
              { name: t('Practice'), tag: t('UNRATED'), color: '#7c9dbf', border: C.blue, badge: t('No rating effect'), badgeColor: C.steelDim,
                desc: t('Play against the built-in engine opponent on a 15×10 container, mirroring the real game mechanic. Unrated — results do not affect qualification.'),
                containerLabel: '15×10', page: 'practice' as Page },
              { name: t('Sandbox'), tag: t('FREE'), color: C.steel, border: C.steelDim, badge: t('No rating effect'), badgeColor: C.steelDim,
                desc: t('Free placement on the 15×11 training container (rows A–K). Toggle rule highlights independently. The bold J/K line marks the competitive ceiling.'),
                containerLabel: t('15×11 + J/K line'), page: 'sandbox' as Page },
            ].map(mode => (
              <div key={mode.name} style={{ border: `1px solid ${mode.border}35`, background: C.graphite2 }} className="p-6 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <span style={{ color: mode.color, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, letterSpacing: '0.12em' }}>{mode.tag}</span>
                  <span style={{ background: `${mode.badgeColor}20`, color: mode.badgeColor, fontSize: 10, padding: '2px 8px', fontFamily: "'JetBrains Mono',monospace" }}>{mode.badge}</span>
                </div>
                <h3 style={{ color: C.deck }} className="text-xl font-semibold">{mode.name}</h3>
                <p style={{ color: C.steel }} className="text-sm leading-relaxed flex-1">{mode.desc}</p>
                <div className="flex items-center justify-between">
                  <span style={{ color: mode.color, border: `1px solid ${mode.border}40`, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, padding: '2px 8px' }}>{mode.containerLabel}</span>
                  {mode.page === 'practice' ? (
                    isLoggedIn && !hasBadge ? (
                      <span style={{ color: C.steelDim, fontSize: 11, fontFamily: "'JetBrains Mono',monospace" }}>{t('After Sandbox tutorial')}</span>
                    ) : (
                      // Sergey, 2026-12-03: guests and badged members open the real
                      // workbench; guests get the sign-in message over it, members play.
                      <button onClick={() => setPage('practice')}
                        style={{ color: mode.color, border: `1px solid ${mode.border}50` }}
                        className="text-xs px-4 py-2 hover:bg-white/5 transition-all">{t('Enter →')}</button>
                    )
                  ) : mode.page === 'play' && !isLoggedIn ? (
                    <span style={{ color: C.steelDim, fontSize: 11, fontFamily: "'JetBrains Mono',monospace" }}>{t('Sign in required')}</span>
                  ) : (
                    <button onClick={() => setPage(mode.page)}
                      style={{ color: mode.color, border: `1px solid ${mode.border}50` }}
                      className="text-xs px-4 py-2 hover:bg-white/5 transition-all">{t('Enter →')}</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* PairSec Bridge — Part I: pair-sec.com */}
      <section style={{ background: `${C.blue}22`, borderTop: `1px solid ${C.blue}50`, borderBottom: `1px solid ${C.blue}50` }} className="py-14">
        <div className="max-w-5xl mx-auto px-4 md:px-6 grid grid-cols-1 md:grid-cols-2 gap-10 items-center">
          <div>
            <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">{t('FROM THE GAME TO REAL WORK')}</p>
            <h2 style={{ color: C.deck }} className="text-2xl font-semibold mb-4">{t('Your loader persona connects to PairSec')}</h2>
            <p style={{ color: C.steel }} className="text-sm leading-relaxed mb-5">
              {t('The in-game “loader / грузчик” identity ties directly to the “Грузанём!” service on PairSec. MidLod qualification and above converts into verified performer status on the platform.')}
            </p>
            <a href="https://pair-sec.com" target="_blank" rel="noopener noreferrer"
              style={{ color: C.cyan, border: `1px solid ${C.cyan}50` }}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm hover:bg-cyan-900/10 transition-all">
              {t('What is PairSec → pair-sec.com')}
            </a>
          </div>
          <div style={{ border: `1px solid ${C.blue}50`, background: `${C.graphite}80`, padding: 20 }}>
            <div style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 11, color: C.steelDim, marginBottom: 14, letterSpacing: '0.1em' }}>{t('QUALIFICATION BRIDGE')}</div>
            {[
              { from: 'UnderLodar – Lodar', to: t('PairSec observer') },
              { from: 'MidLod+', to: t('“Грузанём!” performer listing'), active: true },
              { from: 'LeadLod+', to: t('Verified specialist badge'), active: true },
              { from: 'ProfiLod', to: t('Judge / Consultant bookings'), active: true },
            ].map((row, i) => (
              <div key={i} className="flex flex-wrap items-center gap-3 py-2.5"
                style={{ borderBottom: i < 3 ? `1px solid ${C.cyan}12` : 'none' }}>
                <span style={{ color: row.active ? C.cyan : C.steelDim, fontSize: 11, minWidth: 150, fontFamily: "'JetBrains Mono',monospace" }}>{row.from}</span>
                <span style={{ color: C.steelDim }}>→</span>
                <span style={{ color: row.active ? C.deck : C.steelDim, fontSize: 12 }}>{row.to}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="py-20">
        <div className="max-w-3xl mx-auto px-4 md:px-6">
          <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">{t('FAQ')}</p>
          <h2 style={{ color: C.deck }} className="text-2xl font-semibold mb-8">{t('Common questions')}</h2>
          <div style={{ borderTop: `1px solid ${C.cyan}18` }}>
            {FAQ.map((item, i) => (
              <div key={i} style={{ borderBottom: `1px solid ${C.cyan}18` }}>
                <button onClick={() => setFaqOpen(faqOpen === i ? null : i)}
                  className="w-full flex items-center justify-between py-5 text-left gap-4">
                  <span style={{ color: C.deck }} className="text-sm font-medium">{t(item.q)}</span>
                  <span style={{ color: C.cyan, fontSize: 20, lineHeight: 1, flexShrink: 0, transition: 'transform 0.2s', transform: faqOpen === i ? 'rotate(45deg)' : 'none' }}>+</span>
                </button>
                {faqOpen === i && <p style={{ color: C.steel }} className="text-sm leading-relaxed pb-5">{t(item.a)}</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer — Part C wired, Part K deferred removed */}
      <footer style={{ background: C.graphite2, borderTop: `1px solid ${C.cyan}18` }} className="py-12">
        <div className="max-w-7xl mx-auto px-4 md:px-6">
          <div className="grid md:grid-cols-3 gap-8 mb-10">
            <div className="md:col-span-1">
              <div className="flex items-center gap-3 mb-4">
                <div style={{ background: C.cyan }} className="w-7 h-7 flex items-center justify-center">
                  <GridIcon size={14} color={C.graphite} />
                </div>
                <span style={{ fontFamily: "'JetBrains Mono',monospace", color: C.deck, letterSpacing: '0.06em' }} className="text-sm font-medium">PUZZLESTOW</span>
              </div>
              <p style={{ color: C.steelDim, fontSize: 13, lineHeight: 1.6 }}>{t('Digital version of “Отгрузка” (Shipload). A strategy game for people who think.')}</p>
            </div>
            <div>
              <p style={{ color: C.steel, fontSize: 11, fontFamily: "'JetBrains Mono',monospace", letterSpacing: '0.1em' }} className="mb-4">{t('NAVIGATE')}</p>
              {([
                ...(isLoggedIn ? [{ label: t('Play'), p: 'play' as Page }] : []),
                { label: t('Figures'), p: 'figures' as Page },
                { label: t('Rules'), p: 'rules' as Page }, { label: t('Lore'), p: 'lore' as Page },
                { label: t('Print & Play'), p: 'printplay' as Page },
              ] as { label: string; p: Page }[]).map(l => (
                <button key={l.p} onClick={() => setPage(l.p)}
                  style={{ color: C.steelDim, fontSize: 13, display: 'block', textAlign: 'left' }}
                  className="mb-2 hover:text-deck transition-colors">{l.label}</button>
              ))}
            </div>
            <div>
              <p style={{ color: C.steel, fontSize: 11, fontFamily: "'JetBrains Mono',monospace", letterSpacing: '0.1em' }} className="mb-4">{t('ACCOUNT')}</p>
              {([
                { label: t('Sign In / Sign Up'), p: 'auth' }, { label: t('Profile'), p: 'profile' },
              ] as { label: string; p: Page }[]).map(l => (
                <button key={l.p} onClick={() => setPage(l.p)}
                  style={{ color: C.steelDim, fontSize: 13, display: 'block', textAlign: 'left' }}
                  className="mb-2 hover:text-deck transition-colors">{l.label}</button>
              ))}
            </div>
          </div>
          <div style={{ borderTop: `1px solid ${C.cyan}12` }} className="pt-5 flex flex-wrap items-center justify-between gap-4">
            <span style={{ color: C.steelDim, fontSize: 12, fontFamily: "'JetBrains Mono',monospace" }}>puzzlestow.com — 2026</span>
            <a href={feedbackMailto(t('PuzzleStow feedback'))}
              style={{ color: C.cyan, fontSize: 12 }} className="hover:text-deck transition-colors">
              {t('Feedback')} — {SUPPORT_EMAIL}
            </a>
            <a href="https://pair-sec.com" target="_blank" rel="noopener noreferrer"
              style={{ color: C.steelDim, fontSize: 12 }} className="hover:text-deck transition-colors">pair-sec.com</a>
          </div>
        </div>
      </footer>
    </div>
  )
}
