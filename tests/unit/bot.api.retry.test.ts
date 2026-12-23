// Транспортная устойчивость Bot API: разовый сброс IPv6-соединения при
// отправке контейнера не должен терять картинку (первая реальная PvP/бот-партия,
// Snap Clipboard_Screenshot 2026-12-23: «контейнера я не вижу»).
import { afterEach, describe, expect, it } from 'vitest'
import { sendMessage, sendPhotoBytes } from '../../bot/api.ts'

const originalFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = originalFetch })

describe('bot api transport retry', () => {
  it('retries sendPhoto once after a transient connection reset and saves the container', async () => {
    let attempts = 0
    globalThis.fetch = (async () => {
      attempts++
      if (attempts === 1) throw new Error('client error (SendRequest): connection error: connection reset')
      return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), { status: 200 })
    }) as typeof fetch

    const res = await sendPhotoBytes('tok', 1, new Uint8Array([1, 2, 3]), 'Счёт: 0 : 0.')
    expect(res.ok).toBe(true)
    expect(res.data?.message_id).toBe(42)
    expect(attempts).toBe(2)
  })

  it('does not retry a Telegram API error (ok:false)', async () => {
    let attempts = 0
    globalThis.fetch = (async () => {
      attempts++
      return new Response(JSON.stringify({ ok: false, description: 'Bad Request: chat not found' }), { status: 400 })
    }) as typeof fetch

    const res = await sendMessage('tok', 1, 'hi')
    expect(res.ok).toBe(false)
    expect(attempts).toBe(1)
  })
})
