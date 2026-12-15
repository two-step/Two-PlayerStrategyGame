import { C } from '../lib/palette'

// ── Icons ─────────────────────────────────────────────────────────────────────
/** Shared GridIcon used by the extracted pages. */
export function GridIcon({ size = 16, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth={1.5}>
      <rect x={1} y={1} width={6} height={6} /><rect x={9} y={1} width={6} height={6} />
      <rect x={1} y={9} width={6} height={6} /><rect x={9} y={9} width={6} height={6} />
    </svg>
  )
}

/** Shared MusicIcon used by the extracted pages. */
export function MusicIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5}>
      <path d="M6 14V5l8-2v9" /><circle cx={4} cy={14} r={2} /><circle cx={12} cy={12} r={2} />
    </svg>
  )
}

/** Shared TelegramIcon used by the extracted pages. */
export function TelegramIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={C.blue}>
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8l-1.7 8c-.12.54-.48.67-.96.42l-2.65-1.95-1.27 1.23c-.14.14-.26.26-.54.26l.19-2.72 4.96-4.48c.22-.19-.05-.3-.33-.11L8.31 15.19l-2.62-.82c-.57-.18-.58-.57.12-.84l10.23-3.94c.47-.18.89.11.6.85z" />
    </svg>
  )
}

// Part 8 (Sergey, 2026-09-08: "Дорисовать страницу Sign In/Sign Out") -- the logged-in
// nav state (Profile / Sign out) was left as bare, mismatched text next to fully-drawn
// controls (EN/RU pill, music icon, TEST pill, Play pill) -- these two give it the same
// visual weight as the logged-out "Sign In" pill it sits beside.
/** Shared UserIcon used by the extracted pages. */
export function UserIcon({ size = 14, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth={1.5}>
      <circle cx={8} cy={5} r={3} /><path d="M2 14c0-3 2.5-5 6-5s6 2 6 5" />
    </svg>
  )
}

/** Shared LogoutIcon used by the extracted pages. */
export function LogoutIcon({ size = 15, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke={color} strokeWidth={1.5}>
      <path d="M6 14H3.5A1.5 1.5 0 0 1 2 12.5v-9A1.5 1.5 0 0 1 3.5 2H6" />
      <path d="M10.5 11.5 14 8l-3.5-3.5" /><path d="M14 8H6" />
    </svg>
  )
}

/**
 * Feedback icon: a three-line speech bubble inside a two-arrow loop.
 * Precondition: none. Postcondition: a 24×24 SVG using currentColor for the
 * glyph and the button background for the cut-out lines (no extra palette).
 */
export function FeedbackIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M20 8.5a8.5 8.5 0 0 0-14.7-3.2L3 7.6" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
      <path d="M3.2 3.9v3.9h3.9" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 15.5a8.5 8.5 0 0 0 14.7 3.2L21 16.4" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
      <path d="M20.8 20.1v-3.9h-3.9" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 6.8c-3.4 0-6.1 2.1-6.1 4.7 0 2.6 2.7 4.7 6.1 4.7.8 0 1.5-.1 2.2-.3l2.9 1.7-.8-2.3c1.5-.9 2.4-2.3 2.4-3.8 0-2.6-2.7-4.7-6.1-4.7z" fill="currentColor" />
      <path d="M9.3 9.9h5.4M9.3 11.6h5.4M9.3 13.3h3.8" stroke={C.graphite2} strokeWidth={1.1} strokeLinecap="round" />
    </svg>
  )
}

// ── Part G: Enlarged rule pictograms (64px, blueprint style) ──────────────────
// Every pictogram uses one 8 px unit cell so heights read as cell counts, and
// only ONE illegal element is shown per picture — no duplicated figures.
/** Shared SupportIcon used by the extracted pages. */
export function SupportIcon({ size = 64, color = C.cyan }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <line x1={2} y1={56} x2={62} y2={56} stroke={C.steelDim} strokeWidth={1.5} />
      <text x={2} y={64} fill={color} fontSize={6} fontFamily="JetBrains Mono, monospace">A — floor</text>
      {/* three cells standing on row A, one cell stacked on the middle one: supported */}
      <rect x={8} y={48} width={8} height={8} fill={`${color}18`} stroke={color} strokeWidth={1.3} />
      <rect x={16} y={48} width={8} height={8} fill={`${color}18`} stroke={color} strokeWidth={1.3} />
      <rect x={24} y={48} width={8} height={8} fill={`${color}18`} stroke={color} strokeWidth={1.3} />
      <rect x={16} y={40} width={8} height={8} fill={`${color}30`} stroke={color} strokeWidth={1.3} />
      <text x={4} y={34} fill={C.green} fontSize={6.5} fontFamily="JetBrains Mono, monospace">rests ✓</text>
      {/* a single dashed cell hanging in the air — nothing underneath it */}
      <rect x={46} y={24} width={8} height={8} fill={`${C.red}22`} stroke={C.red} strokeWidth={1.3} strokeDasharray="3 2" />
      <line x1={50} y1={32} x2={50} y2={54} stroke={C.red} strokeWidth={0.8} strokeDasharray="2 3" opacity={0.5} />
      <text x={34} y={18} fill={C.red} fontSize={6.5} fontFamily="JetBrains Mono, monospace">floats ✗</text>
    </svg>
  )
}

/** Shared StepsIcon used by the extracted pages. */
export function StepsIcon({ size = 64, color = C.blue }: { size?: number; color?: string }) {
  // Columns are drawn as stacks of unit cells so the step height is countable.
  const stack = (x: number, cells: number, c: string) =>
    Array.from({ length: cells }, (_, i) => (
      <rect key={`${x}-${i}`} x={x} y={56 - (i + 1) * 8} width={8} height={8} fill={`${c}1f`} stroke={c} strokeWidth={1.3} />
    ))
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <line x1={2} y1={56} x2={62} y2={56} stroke={C.steelDim} strokeWidth={1.5} />
      {stack(6, 1, color)}{stack(14, 2, color)}{stack(22, 3, color)}
      <text x={4} y={26} fill={C.green} fontSize={7} fontFamily="JetBrains Mono, monospace">Δ1 ✓</text>
      {stack(38, 1, C.red)}{stack(46, 5, C.red)}
      <text x={36} y={12} fill={C.red} fontSize={7} fontFamily="JetBrains Mono, monospace">Δ4 ✗</text>
    </svg>
  )
}

/** Shared OverhangIcon used by the extracted pages. */
export function OverhangIcon({ size = 64, color = '#7c9dbf' }: { size?: number; color?: string }) {
  // F07 (2×2) is the support; F05 (5 cells) is set on it so only two cells rest on F07
  // and three hang in the air. A figure is placed as ONE piece, so the whole F05 is red —
  // the dashed bracket only points at the three cells that overhang.
  const support = (x: number, y: number) => (
    <rect key={`s${x}-${y}`} x={x} y={y} width={8} height={8} fill={`${color}30`} stroke={color} strokeWidth={1.3} />
  )
  const piece = (x: number) => (
    <rect key={`p${x}`} x={x} y={32} width={8} height={8} fill={`${C.red}33`} stroke={C.red} strokeWidth={1.3} />
  )
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <line x1={2} y1={56} x2={62} y2={56} stroke={C.steelDim} strokeWidth={1.5} />
      {support(8, 48)}{support(16, 48)}{support(8, 40)}{support(16, 40)}
      {piece(8)}{piece(16)}{piece(24)}{piece(32)}{piece(40)}
      <path d="M24 40 L24 44 L48 44 L48 40" stroke={C.red} strokeWidth={1} strokeDasharray="2 2" fill="none" />
      <text x={26} y={52} fill={C.red} fontSize={6.5} fontFamily="JetBrains Mono, monospace">3/5 ✗</text>
      <text x={8} y={28} fill={C.red} fontSize={6.5} fontFamily="JetBrains Mono, monospace">F05</text>
      <text x={6} y={62} fill={color} fontSize={6} fontFamily="JetBrains Mono, monospace">F07</text>
    </svg>
  )
}

/** Shared PathIcon used by the extracted pages. */
export function PathIcon({ size = 64, color = C.green }: { size?: number; color?: string }) {
  // Canon 44d: the loader stands on the floor BEHIND the cargo, where he stood to lower
  // it, and walks back to A0 over the tops of the placed figures — climbing up and
  // stepping down. The cargo never moves and nobody flies.
  const cell = (x: number, y: number) => (
    <rect key={`${x}-${y}`} x={x} y={y} width={8} height={8} fill={`${C.blue}20`} stroke={C.blue} strokeWidth={1.2} />
  )
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <line x1={2} y1={58} x2={62} y2={58} stroke={C.steelDim} strokeWidth={1.5} />
      {/* placed cargo: a hill of 1-3-2-1 cells between the loader and A0 */}
      {cell(16, 50)}
      {cell(24, 50)}{cell(24, 42)}{cell(24, 34)}
      {cell(32, 50)}{cell(32, 42)}
      {cell(40, 50)}
      {/* loader on the floor behind the cargo, not on top of it */}
      <circle cx={52} cy={46.5} r={2.2} fill={color} />
      <path d="M52 49 L52 53 M49 51 L55 51 M52 53 L50 57 M52 53 L54 57" stroke={color} strokeWidth={1.3} strokeLinecap="round" />
      {/* dashed route: climb the stack, walk the tops, step down to A0 */}
      <path d="M52 57 L52 50 L40 50 L40 42 L32 42 L32 34 L24 34 L24 50 L16 50 L16 56 L13 56" stroke={color} strokeWidth={1.8} strokeDasharray="3 2" fill="none" />
      <path d="M16 53 L12 56 L16 59" stroke={color} strokeWidth={1.6} fill="none" />
      <circle cx={8} cy={54} r={4} fill={C.cyan} />
      <text x={1} y={64} fill={C.cyan} fontSize={6} fontFamily="JetBrains Mono, monospace">A0</text>
      <text x={2} y={12} fill={color} fontSize={6.5} fontFamily="JetBrains Mono, monospace">≤3 up and down</text>
    </svg>
  )
}

/** Transit: a 2-wide figure may pass a narrow corridor but cannot turn into 3 high. */
export function TransitIcon({ size = 64, color = C.blue }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <rect x={4} y={26} width={22} height={12} fill={`${color}18`} stroke={color} strokeWidth={1.5} />
      <rect x={4} y={29} width={22} height={6} fill={`${color}35`} stroke="none" />
      <path d="M28 32 L40 32" stroke={color} strokeWidth={1.8} strokeDasharray="3 2" />
      <path d="M37 29 L40 32 L37 35" stroke={color} strokeWidth={1.5} fill="none" />
      <rect x={44} y={22} width={8} height={20} fill={`${C.red}18`} stroke={C.red} strokeWidth={1.5} strokeDasharray="3 2" />
      <text x={42} y={16} fill={C.red} fontSize={8} fontFamily="JetBrains Mono, monospace">× turn</text>
      <text x={4} y={52} fill={color} fontSize={7} fontFamily="JetBrains Mono, monospace">2 wide → 3 high</text>
    </svg>
  )
}

/** Bounding dimensions: the figure's narrowest cross-section decides passage. */
export function DimensionsIcon({ size = 64, color = '#7c9dbf' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <rect x={8} y={22} width={10} height={10} fill={`${color}22`} stroke={color} strokeWidth={1.5} />
      <rect x={8} y={32} width={10} height={10} fill={`${color}22`} stroke={color} strokeWidth={1.5} />
      <path d="M6 22 L6 42 M4 22 L8 22 M4 42 L8 42" stroke={color} strokeWidth={1.2} />
      <text x={2} y={51} fill={color} fontSize={7} fontFamily="JetBrains Mono, monospace">2 × 2</text>
      <rect x={34} y={12} width={8} height={40} fill={`${C.red}15`} stroke={C.red} strokeWidth={1.5} strokeDasharray="3 2" />
      <text x={32} y={58} fill={C.red} fontSize={7} fontFamily="JetBrains Mono, monospace">gap 1</text>
      <path d="M20 32 L32 32" stroke={C.red} strokeWidth={1.8} />
      <path d="M29 29 L32 32 L29 35" stroke={C.red} strokeWidth={1.5} fill="none" />
    </svg>
  )
}

/** Anti-fool rule: the same figure may not be requested immediately after the opponent. */
export function RepeatIcon({ size = 64, color = '#7c9dbf' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <rect x={4} y={10} width={24} height={16} fill={`${color}18`} stroke={color} strokeWidth={1.5} />
      <text x={8} y={21} fill={color} fontSize={9} fontFamily="JetBrains Mono, monospace">F07</text>
      <text x={4} y={34} fill={C.steelDim} fontSize={6.5} fontFamily="JetBrains Mono, monospace">opponent asked</text>
      <rect x={34} y={10} width={24} height={16} fill={`${C.red}18`} stroke={C.red} strokeWidth={1.5} strokeDasharray="3 2" />
      <text x={38} y={21} fill={C.red} fontSize={9} fontFamily="JetBrains Mono, monospace">F07</text>
      <text x={34} y={34} fill={C.red} fontSize={6.5} fontFamily="JetBrains Mono, monospace">repeat ✗</text>
      <path d="M30 18 L33 18" stroke={C.red} strokeWidth={1.5} />
      <text x={10} y={52} fill={C.green} fontSize={7} fontFamily="JetBrains Mono, monospace">ask a different figure</text>
    </svg>
  )
}

/** Shared RowIcon used by the extracted pages. */
export function RowIcon({ size = 64, color = C.green }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <rect x={4} y={26} width={56} height={12} fill={`${color}22`} stroke={color} strokeWidth={2} />
      {[4,12,20,28,36,44,52].map(x => (
        <rect key={x} x={x} y={26} width={8} height={12} fill={`${color}28`} stroke={color} strokeWidth={0.8} />
      ))}
      <text x={14} y={20} fill={color} fontSize={9} fontFamily="JetBrains Mono, monospace">ROW CLOSED ✓</text>
    </svg>
  )
}
