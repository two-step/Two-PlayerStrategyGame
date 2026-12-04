// Pure helpers for the Telegram webhook — no Deno/Supabase globals, unit-tested.

export function verifyWebhookSecret(headers: Headers, secret: string): boolean {
  if (!secret) return false
  const supplied = headers.get('x-telegram-bot-api-secret-token') ?? ''
  return supplied === secret
}

export interface IncomingUpdate {
  update_id: number
  message?: {
    message_id?: number
    chat?: { id?: number }
    from?: { id?: number; first_name?: string; language_code?: string }
    text?: string
  }
}

/** Telegram sends many update kinds; this bot only consumes text messages. */
export function isTextUpdate(value: unknown): value is IncomingUpdate {
  if (typeof value !== 'object' || value === null) return false
  const u = value as Record<string, unknown>
  if (typeof u.update_id !== 'number' || !Number.isFinite(u.update_id)) return false
  const msg = u.message
  if (typeof msg !== 'object' || msg === null) return false
  const m = msg as Record<string, unknown>
  const chat = m.chat
  if (typeof chat !== 'object' || chat === null) return false
  const c = chat as Record<string, unknown>
  return typeof c.id === 'number' && typeof m.text === 'string'
}
