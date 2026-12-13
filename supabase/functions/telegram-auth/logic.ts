// Pure validation helpers for the Telegram → Supabase session exchange.
// Kept free of Deno imports so the web test suite can import them directly.

export interface TelegramLoginPayload {
  id: number
  first_name: string
  last_name?: string
  username?: string
  photo_url?: string
  auth_date: number
  hash: string
}

export interface PayloadCheck {
  ok: boolean
  error?: string
  value?: TelegramLoginPayload
}

const HASH = /^[0-9a-f]{64}$/i

/** Telegram's canonical check string: sorted key=value lines, excluding `hash`. */
export function telegramCheckString(payload: Record<string, unknown>): string {
  return Object.keys(payload)
    .filter((key) => key !== 'hash' && payload[key] !== undefined && payload[key] !== null)
    .sort()
    .map((key) => `${key}=${String(payload[key])}`)
    .join('\n')
}

export function telegramUserEmail(id: number): string {
  return `telegram-${id}@users.puzzlestow.local`
}

export function safeTelegramName(payload: TelegramLoginPayload): string {
  const full = `${payload.first_name ?? ''} ${payload.last_name ?? ''}`.trim()
  return full || payload.username || `Telegram ${payload.id}`
}

export type TelegramLinkDecision = 'link' | 'already' | 'conflict'

/**
 * What a signed-in caller may do with this Telegram account.
 * Preconditions: `ownerUserId` is the row that already holds this telegram_id, if any.
 * Postconditions: 'link' (free), 'already' (same account, nothing to change) or
 * 'conflict' (another PuzzleStow account owns it — never steal it silently).
 */
export function resolveTelegramLink(currentUserId: string, ownerUserId: string | null): TelegramLinkDecision {
  if (!ownerUserId) return 'link'
  return ownerUserId === currentUserId ? 'already' : 'conflict'
}

/** Shape + freshness gate before the HMAC is even computed. */
export function validateTelegramPayload(
  input: unknown,
  nowSeconds = Math.floor(Date.now() / 1000),
  maxAgeSeconds = 15 * 60,
): PayloadCheck {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, error: 'Body must be a JSON object' }
  }
  const raw = input as Record<string, unknown>
  for (const key of ['id', 'first_name', 'auth_date', 'hash']) {
    if (typeof raw[key] !== 'string' && typeof raw[key] !== 'number') {
      return { ok: false, error: `Missing or invalid ${key}` }
    }
  }
  const id = Number(raw.id)
  const authDate = Number(raw.auth_date)
  const hash = String(raw.hash).toLowerCase()
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Invalid Telegram id' }
  if (!Number.isSafeInteger(authDate) || authDate <= 0) return { ok: false, error: 'Invalid auth_date' }
  if (!HASH.test(hash)) return { ok: false, error: 'Invalid hash' }
  if (nowSeconds - authDate > maxAgeSeconds) return { ok: false, error: 'Telegram login expired' }
  if (authDate > nowSeconds + 60) return { ok: false, error: 'auth_date is in the future' }
  const value: TelegramLoginPayload = {
    id,
    first_name: String(raw.first_name).slice(0, 128),
    auth_date: authDate,
    hash,
  }
  for (const key of ['last_name', 'username', 'photo_url'] as const) {
    if (typeof raw[key] === 'string') value[key] = String(raw[key]).slice(0, 512)
  }
  return { ok: true, value }
}
