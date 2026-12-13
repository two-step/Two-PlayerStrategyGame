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
    message_thread_id?: number
  }
  callback_query?: {
    id?: string
    from?: { id?: number; first_name?: string; language_code?: string }
    data?: string
    message?: { message_id?: number; chat?: { id?: number }; message_thread_id?: number }
  }
  widget_query?: {
    id?: string
    from?: { id?: number; first_name?: string; language_code?: string }
    data?: string
    chat?: { id?: number }
    message_id?: number
  }
  my_chat_member?: {
    chat?: { id?: number; type?: string }
    from?: { id?: number; language_code?: string }
    new_status?: string
  }
}

/**
 * Telegram sends many update kinds; this bot consumes text messages and inline
 * button presses. Callback queries must be answered, so they cannot be dropped
 * at the gate — the spinner would never stop.
 */
export function isBotUpdate(value: unknown): value is IncomingUpdate {
  if (typeof value !== 'object' || value === null) return false
  const u = value as Record<string, unknown>
  if (typeof u.update_id !== 'number' || !Number.isFinite(u.update_id)) return false

  const cb = u.callback_query
  if (typeof cb === 'object' && cb !== null) {
    const q = cb as Record<string, unknown>
    const msg = q.message
    if (typeof msg !== 'object' || msg === null) return false
    const chat = (msg as Record<string, unknown>).chat
    if (typeof chat !== 'object' || chat === null) return false
    const id = (chat as Record<string, unknown>).id
    return typeof q.id === 'string' && typeof q.data === 'string' && typeof id === 'number'
  }

  const wq = u.widget_query
  if (typeof wq === 'object' && wq !== null) {
    const q = wq as Record<string, unknown>
    const chat = q.chat
    const from = q.from
    if (typeof chat !== 'object' || chat === null) return false
    const id = (chat as Record<string, unknown>).id
    const userId = typeof from === 'object' && from !== null ? (from as Record<string, unknown>).id : undefined
    return typeof q.id === 'string' && typeof q.data === 'string' && (typeof id === 'number' || typeof userId === 'number')
  }

  // Бот добавлен в группу обсуждения: приветствие отправляется без команды.
  const member = u.my_chat_member
  if (typeof member === 'object' && member !== null) {
    const m = member as Record<string, unknown>
    const chat = m.chat
    if (typeof chat !== 'object' || chat === null) return false
    const c = chat as Record<string, unknown>
    return typeof c.id === 'number' && typeof m.new_status === 'string'
  }

  const msg = u.message
  if (typeof msg !== 'object' || msg === null) return false
  const m = msg as Record<string, unknown>
  const chat = m.chat
  if (typeof chat !== 'object' || chat === null) return false
  const c = chat as Record<string, unknown>
  return typeof c.id === 'number' && typeof m.text === 'string'
}
