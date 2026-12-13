// Telegram Login Widget → Supabase session (web).
//
// Supabase Auth has no `telegram` provider, so the widget's signed payload is
// exchanged by the `telegram-auth` Edge Function: it verifies the HMAC with the
// bot token, finds or creates the account, and returns real Supabase tokens.
// The `custom:telegram` OIDC provider the mobile app expects is NOT enabled on
// this project (authorize answers 400 validation_failed), so both clients have
// to go through the same function.
//
// Two modes share one payload:
//   signin — no session yet: the function resolves the account and issues tokens.
//   link   — signed in by email: the function attaches telegram_id to that row
//            instead of creating a second account. It tells the two apart by the
//            `Authorization` header supabase-js sends on invoke().
import { supabase } from './supabaseClient'

/** Bot whose BotFather domain is www.puzzlestow.com — the widget refuses any other host. */
export const TELEGRAM_BOT = 'puzzlestow_bot'
/** Host the widget renders on (verified against oauth.telegram.org/embed). */
export const TELEGRAM_WIDGET_HOST = 'www.puzzlestow.com'
/** Fallback contact when the widget cannot load at all. */
export const TELEGRAM_BOT_URL = `https://t.me/${TELEGRAM_BOT}`

/** Shape Telegram hands to `data-onauth` (all values arrive as strings). */
export interface TelegramWidgetUser {
  id?: string | number
  first_name?: string
  last_name?: string
  username?: string
  photo_url?: string
  auth_date?: string | number
  hash?: string
}

export type TelegramAuthMode = 'signin' | 'link'

export interface TelegramAuthResult {
  ok: boolean
  /** True when the function linked Telegram to the already signed-in account. */
  linked?: boolean
  error?: string
}

/** Signed fields the function validates — nothing else is forwarded. */
const PAYLOAD_FIELDS = ['id', 'first_name', 'last_name', 'username', 'photo_url', 'auth_date', 'hash'] as const

/**
 * Keeps only Telegram's signed fields, as strings.
 * Preconditions: `user` is whatever the widget posted.
 * Postconditions: an object the Edge Function can validate; missing hash/id stay absent.
 */
export function telegramPayload(user: TelegramWidgetUser): Record<string, string> {
  const payload: Record<string, string> = {}
  for (const field of PAYLOAD_FIELDS) {
    const value = user[field]
    if (value === undefined || value === null || value === '') continue
    payload[field] = String(value)
  }
  return payload
}

/** Reads the `{ error }` body of a failed invocation instead of showing "non-2xx". */
async function invocationError(error: unknown): Promise<string> {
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
  return error instanceof Error ? error.message : 'Telegram sign-in failed'
}

interface TelegramAuthResponse {
  access_token?: string
  refresh_token?: string
  linked?: boolean
  user_id?: string
}

/**
 * Sends the widget payload to `telegram-auth` and, in signin mode, installs the
 * returned session so the app is signed in when this resolves.
 * Preconditions: `user` carries a fresh hash (the function rejects anything older than 15 min).
 * Postconditions: ok=true means a session exists (signin) or telegram_id is stored (link).
 */
export async function completeTelegramAuth(
  user: TelegramWidgetUser,
  mode: TelegramAuthMode,
): Promise<TelegramAuthResult> {
  const payload = telegramPayload(user)
  if (!payload.hash || !payload.id) return { ok: false, error: 'Telegram returned no signature' }

  const { data, error } = await supabase.functions.invoke<TelegramAuthResponse>('telegram-auth', { body: payload })
  if (error) return { ok: false, error: await invocationError(error) }
  if (!data) return { ok: false, error: 'Telegram sign-in returned nothing' }

  if (data.linked || mode === 'link') {
    // In link mode a token response would mean the function took the sign-in
    // path (it never saw the caller's JWT) — i.e. it created a second account.
    // Report that instead of pretending the profile is linked.
    if (mode === 'link' && !data.linked) {
      return { ok: false, error: 'The server did not link this Telegram account. Sign in again and retry.' }
    }
    return { ok: true, linked: true }
  }

  if (!data.access_token || !data.refresh_token) return { ok: false, error: 'Telegram sign-in returned no session' }
  const { error: sessionError } = await supabase.auth.setSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  })
  if (sessionError) {
    // setSession() validates the token with GET /auth/v1/user. A browser
    // extension that rewrites requests (AdGuard HTTPS filtering/Stealth) strips
    // the Authorization header there, so a perfectly good session is rejected
    // with this raw 401. Use the same diagnostic as the profile loader.
    if (/valid Bearer token|no_authorization/i.test(sessionError.message)) {
      return {
        ok: false,
        error: 'The server did not receive your sign-in token. A VPN or proxy browser extension is the usual reason — switch it off for this site and retry.',
      }
    }
    return { ok: false, error: sessionError.message }
  }
  return { ok: true }
}
