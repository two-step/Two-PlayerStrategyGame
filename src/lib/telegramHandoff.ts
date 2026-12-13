// Pure helpers for the Telegram web→mobile handoff.

export const HANDOFF_FIELDS = ['id', 'first_name', 'last_name', 'username', 'photo_url', 'auth_date', 'hash'] as const

/** Codes are generated with crypto.randomUUID() — keep that shape only. */
export function isValidHandoffCode(code: string | null): code is string {
  return !!code && /^[A-Za-z0-9_-]{16,128}$/.test(code)
}

/** Only signed widget fields go to the relay; extra UI fields are ignored. */
export function handoffPayload(source: URLSearchParams): Record<string, string> {
  const payload: Record<string, string> = {}
  for (const field of HANDOFF_FIELDS) {
    const value = source.get(field)
    if (value) payload[field] = value
  }
  return payload
}
