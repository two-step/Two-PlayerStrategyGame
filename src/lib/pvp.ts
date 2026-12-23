// Client helpers for the Telegram Mini App PvP screen (`/tg-pvp`).
//
// The Mini App authenticates with Telegram.WebApp.initData (HMAC-validated by the
// `tg-pvp` Edge Function); no Supabase session is needed. Everything the screen
// derives from the server state — placement previews, ghost cells, legality —
// runs the same src/engine/rules.ts as the rest of the site.

import {
  cellKey,
  checkPlacement,
  computePlacementFromAnchor,
  computePlacementFromDots,
  formatNotation,
  type Cells,
  type FigureDef,
} from '../engine/rules'
import { translate, type Lang } from './i18n'
import { supabase } from './supabaseClient'
import { TELEGRAM_BOT } from './telegramAuth'
import type { PvpStateView, PvpStage, PvpWinnerReason, Side } from '../../supabase/functions/tg-pvp/logic'

export type { PvpStateView, Side }

export const PVP_FUNCTION = 'tg-pvp'
export const PVP_ROWS = 11
/** Route of the Mini App screen (served by the SPA; also the bot's web_app URL). */
export const PVP_PATH = '/tg-pvp'
export const PVP_PAGE_URL = 'https://www.puzzlestow.com/tg-pvp'
export const PVP_GAME_STORAGE_KEY = 'ps_pvp_game'

export interface PvpPlayerInfo {
  name: string
  telegramId: number | null
  avatarUrl?: string | null
  qualification?: string | null
  wins?: number
  losses?: number
}

export interface PvpView {
  role: 'player' | 'spectator'
  side: Side | null
  state: PvpStateView
  players: { A: PvpPlayerInfo | null; B: PvpPlayerInfo | null }
  spectators: number
}

/** Minimal slice of Telegram.WebApp used by the PvP screen (keeps tests DOM-only). */
export interface PvpWebApp {
  initData: string
  initDataUnsafe?: {
    start_param?: string
    user?: { id?: number; language_code?: string }
  }
  ready?: () => void
  expand?: () => void
  setHeaderColor?: (color: string) => void
  setBackgroundColor?: (color: string) => void
  openTelegramLink?: (url: string) => void
  openLink?: (url: string) => void
}

export function getTelegramWebApp(): PvpWebApp | null {
  if (typeof window === 'undefined') return null
  const tg = (window as unknown as { Telegram?: { WebApp?: PvpWebApp } }).Telegram
  return tg?.WebApp ?? null
}

/**
 * Loads Telegram's WebApp script when the page is opened outside the app shell
 * (production SPA route). Resolves null on timeout/offline — never rejects.
 */
export function loadTelegramWebApp(timeoutMs = 4000): Promise<PvpWebApp | null> {
  if (typeof window === 'undefined') return Promise.resolve(null)
  const existing = getTelegramWebApp()
  if (existing) return Promise.resolve(existing)
  return new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = 'https://telegram.org/js/telegram-web-app.js'
    script.async = true
    let done = false
    const finish = (value: PvpWebApp | null) => {
      if (done) return
      done = true
      resolve(value)
    }
    script.onload = () => finish(getTelegramWebApp())
    script.onerror = () => finish(null)
    window.setTimeout(() => finish(getTelegramWebApp()), timeoutMs)
    document.head.appendChild(script)
  })
}

/** Bot language_code → site Lang (be → BY, ru → RU, anything else → EN). */
export function resolvePvpLang(languageCode: string | undefined | null): Lang {
  const code = (languageCode ?? '').toLowerCase()
  if (code.startsWith('be')) return 'BY'
  if (code.startsWith('ru')) return 'RU'
  return 'EN'
}

export function readStartParamFromInitData(initData: string): string {
  try {
    return new URLSearchParams(initData).get('start_param') ?? ''
  } catch {
    return ''
  }
}

/**
 * Launch params the bot puts on the Mini App URL when a startapp deep link is
 * not supported by the client and the bot has to reply with a web_app button.
 * `start_param` from initData still wins: it is the signed Telegram value.
 */
export function readPvpLaunchParams(search?: string): { code: string | null; lang: Lang | null } {
  const raw = search ?? (typeof window === 'undefined' ? '' : window.location.search)
  let params: URLSearchParams
  try {
    params = new URLSearchParams(raw)
  } catch {
    return { code: null, lang: null }
  }
  const code = normalizePvpCode(params.get('startapp') ?? params.get('start') ?? params.get('code'))
  const rawLang = (params.get('lang') ?? '').toLowerCase()
  const lang: Lang | null = rawLang === 'ru' || rawLang === 'en'
    ? rawLang.toUpperCase() as Lang
    : rawLang === 'by' || rawLang === 'be'
      ? 'BY'
      : null
  return { code, lang }
}

export function normalizePvpCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const code = raw.trim().toUpperCase()
  return /^[A-Z0-9]{4,12}$/.test(code) ? code : null
}

/** Deep link that opens the Mini App straight into a game/spectator seat. */
export function pvpShareLink(code: string): string {
  return `https://t.me/${TELEGRAM_BOT}?startapp=${encodeURIComponent(code)}`
}

export function pvpShareUrl(code: string, inviteText: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(pvpShareLink(code))}&text=${encodeURIComponent(inviteText)}`
}

export function rememberPvpGame(gameId: string): void {
  try {
    window.localStorage.setItem(PVP_GAME_STORAGE_KEY, gameId)
  } catch {
    // storage disabled — session-only
  }
}

export function recallPvpGame(): string | null {
  try {
    return window.localStorage.getItem(PVP_GAME_STORAGE_KEY)
  } catch {
    return null
  }
}

export function forgetPvpGame(): void {
  try {
    window.localStorage.removeItem(PVP_GAME_STORAGE_KEY)
  } catch {
    // ignore
  }
}

/** Extracts the `{ error }` body of a failed invocation instead of "non-2xx". */
async function pvpInvocationError(error: unknown): Promise<string> {
  const context = (error as { context?: unknown })?.context as Response | undefined
  if (context && typeof context.clone === 'function') {
    const body = await context.clone().text().catch(() => '')
    try {
      const parsed = JSON.parse(body) as { error?: unknown }
      if (typeof parsed.error === 'string' && parsed.error) return parsed.error
    } catch {
      if (body) return body.slice(0, 200)
    }
  }
  return error instanceof Error ? error.message : 'Connection error'
}

/** Calls the `tg-pvp` Edge Function; throws Error with the server's message. */
export async function pvpInvoke<T = PvpView>(initData: string, payload: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(PVP_FUNCTION, {
    body: { initData, ...payload },
  })
  if (error) throw new Error(await pvpInvocationError(error))
  if (!data) throw new Error('Empty response from the game server')
  return data
}

// ── Placement preview (same engine check the server runs) ─────────────────────

export interface PvpPreview {
  cells: Cells | null
  notation: string
  ghostCells: Set<string> | undefined
  valid: boolean
  needsFairPlay: boolean
  overhangPct: number
  reason: string | null
  outOfBounds: boolean
}

/**
 * Preview a click-to-place selection on the local board.
 * Preconditions: `points` are the clicked reference dots in click order (dot1 first).
 * Postconditions: ghostCells is undefined when incomplete or outside the container;
 * `valid` mirrors checkPlacement(ok); `needsFairPlay` mirrors the >50 % overhang ask.
 */
export function previewPlacement(
  fig: FigureDef,
  points: { r: number; c: number }[],
  filled: Set<string>,
  rows = PVP_ROWS,
): PvpPreview {
  const needed = fig.dots.length >= 2 ? 2 : 1
  const empty: PvpPreview = {
    cells: null, notation: '', ghostCells: undefined, valid: false, needsFairPlay: false, overhangPct: 0, reason: null, outOfBounds: false,
  }
  if (points.length < needed) return empty
  const used = points.slice(0, needed)
  const cells = needed === 2 ? computePlacementFromDots(fig, used) : computePlacementFromAnchor(fig, 0, used[0])
  if (!cells) return { ...empty, reason: 'Notation does not match this figure’s reference dots' }
  const notation = formatNotation(fig.id, used, rows)
  const check = checkPlacement(cells, filled, rows)
  const outOfBounds = !check.ok && check.reason === 'Placement goes outside the container'
  return {
    cells,
    notation,
    ghostCells: outOfBounds ? undefined : new Set(cells.map(([r, c]) => cellKey(r, c))),
    valid: check.ok,
    needsFairPlay: !check.ok && Boolean(check.needsFairPlay),
    overhangPct: Math.round((check.overhangRatio ?? 0) * 100),
    reason: check.ok ? null : (check.reason ?? null),
    outOfBounds,
  }
}

// ── Server error → localized text ─────────────────────────────────────────────

const PVP_ERROR_KEYS: Record<string, string> = {
  'Turn already changed — refresh the board': 'Turn already changed — the board has been refreshed.',
  'Figure is not available': 'This figure is no longer available.',
  'This figure cannot be requested back immediately': 'This figure cannot be requested back immediately.',
  'Game not found': 'Game not found.',
  'Invalid code': 'Invalid code.',
  'Only players can move': 'Only players can move.',
  'Not your turn': 'Not your turn.',
  'Join the game first': 'Join the game first.',
  'Game is not active': 'The game is not active.',
  'Fair-play decision is pending': 'Fair-play decision is pending.',
  'No figure is waiting to be placed': 'No figure is waiting to be placed.',
  'It is not the ordering stage': 'It is not the ordering stage.',
  'No fair-play decision is pending': 'No fair-play decision is pending.',
}

/**
 * Fetch the canonical `puzzlestow-match-bundle` for an intermediate or final
 * state and trigger a local JSON download. The site's Practice → «Load game for
 * review…» opens this file for replay with continuation / move replacement.
 */
export async function downloadPvpReview(initData: string, gameId: string, code: string): Promise<void> {
  const { bundle } = await pvpInvoke<{ bundle: unknown }>(initData, { action: 'review', gameId })
  const text = JSON.stringify(bundle, null, 2)
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `puzzlestow-pvp-${code || gameId.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function pvpErrorMessage(lang: Lang, error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  const mapped = PVP_ERROR_KEYS[raw]
  if (mapped) return translate(lang, mapped)
  if (!raw || /Failed to fetch|NetworkError|load failed/i.test(raw)) return translate(lang, 'Connection error. Try again.')
  return raw
}

export function resultReasonKey(reason: PvpWinnerReason | null): string {
  switch (reason) {
    case 'five_lines': return 'Five lines closed.'
    case 'sealed_exit': return 'The exit was sealed (44d).'
    case 'pass': return 'Pass — no legal placement.'
    case 'cargo':
    case 'draw': return 'Cargo exhausted — result by score.'
    default: return ''
  }
}

export function stagePromptKey(stage: PvpStage): string {
  switch (stage) {
    case 'waiting': return 'Waiting for the game to start…'
    case 'order': return 'Your turn: request a figure for the opponent.'
    case 'place': return 'Your turn: place {fig} in your container.'
    case 'fair_play': return 'Fair play: opponent asks to approve {fig} ({pct}% overhang).'
    default: return ''
  }
}
