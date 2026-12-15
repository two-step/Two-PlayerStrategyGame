

// ── Brand colors ──────────────────────────────────────────────────────────────
// Shared with MiniAppPvp (the Telegram PvP screen reuses the site palette).
/** Shared C used by the extracted pages. */
export const C = {
  graphite: '#1C1F26',
  graphite2: '#22262f',
  graphite3: '#2a2f3a',
  blue: '#1F4F82',
  blueLight: '#2563a8',
  cyan: '#1FA7A3',
  deck: '#F5F7FA',
  steel: '#A3A9B5',
  // 2026-12-02: raise the dim steel to the value already held by --color-steel-dim in
  // index.css. Most inline labels/borders used the darker hex and read as disabled.
  steelDim: '#6b7280',
  green: '#3BB273',
  red: '#D6456F',
} as const
