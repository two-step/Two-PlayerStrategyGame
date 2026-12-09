// Inline-фолбэк выбора клетки: работает, когда Bot API запретил виджет.

import { describe, expect, it } from 'vitest'
import { loadFigures } from '../../bot/figures.ts'
import { createSession } from '../../bot/game.ts'
import { routeUpdate } from '../../bot/handlers.ts'
import { t } from '../../bot/i18n.ts'
import { CB, parseCallback, placeKeyboard, rowLabel } from '../../bot/keyboards.ts'
import { MemorySessionStore } from '../../bot/sessionStore.ts'

interface ApiCall {
  method: string
  body: Record<string, unknown>
}

async function withApi<T>(run: (calls: ApiCall[]) => Promise<T>): Promise<T> {
  const calls: ApiCall[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = String(input).split('/').pop() ?? ''
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
    calls.push({ method, body })
    return new Response(JSON.stringify({ ok: true, result: { message_id: 50 } }), { status: 200 })
  }) as typeof fetch
  try {
    return await run(calls)
  } finally {
    globalThis.fetch = original
  }
}

function callback(chatId: number, data: string, messageId = 42) {
  return {
    update_id: 1,
    callback_query: {
      id: 'cb1',
      from: { language_code: 'ru' },
      data,
      message: { message_id: messageId, chat: { id: chatId } },
    },
  }
}

describe('inline placement fallback (B4)', () => {
  it('is not shown in the active notation-only prompt', () => {
    const kb = placeKeyboard('ru')
    const callbacks = kb.inline_keyboard.flat().map((b) => b.callback_data)
    expect(callbacks).toContain(CB.notation)
    expect(callbacks).not.toContain(`${CB.fbRowPrefix}10`)
    expect(callbacks).not.toContain(`${CB.fbRotPrefix}0`)
    const prompt = t('ru', 'yourCargo', { fig: 'F24', size: 5, hint: t('ru', 'placementHint') })
    expect(prompt).toContain('24B14A11')
  })

  it('keeps A at the bottom and K at the top', () => {
    expect(rowLabel(11, 10)).toBe('A')
    expect(rowLabel(11, 0)).toBe('K')
    const kb = placeKeyboard('ru', { rows: 11, row: null, q: 0 })
    const data = kb.inline_keyboard.flat().map((b) => b.callback_data)
    expect(data).toContain(`${CB.fbRowPrefix}10`)
    expect(data).toContain(`${CB.fbRowPrefix}0`)
    expect(parseCallback(`${CB.fbRowPrefix}10`)).toEqual({ kind: 'fbRow', row: 10 })
    expect(parseCallback(`${CB.fbColPrefix}14`)).toEqual({ kind: 'fbCol', col: 14 })
    expect(parseCallback(`${CB.fbRotPrefix}3`)).toEqual({ kind: 'fbRot', q: 3 })
    expect(parseCallback(CB.fbBack)).toEqual({ kind: 'fbBack' })
    expect(parseCallback(`${CB.fbRowPrefix}11`)).toEqual({ kind: 'unknown' })
  })

  it('edits the keyboard on row and rotation, then places by column', async () => {
    const figures = loadFigures()
    const store = new MemorySessionStore()
    const session = createSession(305, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 7) ?? null
    await store.save(session)
    const deps = { figures, store }

    await withApi(async (calls) => {
      await routeUpdate('t', callback(305, `${CB.fbRowPrefix}10`), deps)
      const edited = calls.filter((c) => c.method === 'editMessageReplyMarkup')
      expect(edited).toHaveLength(1)
      expect(edited[0].body.message_id).toBe(42)
      expect(JSON.stringify(edited[0].body.reply_markup)).toContain(`${CB.fbColPrefix}0`)
      expect(JSON.stringify(edited[0].body.reply_markup)).toContain(`${CB.fbRotPrefix}0`)
      expect(await store.load(305)).toMatchObject({ fallbackRow: 10, fallbackQ: 0 })
    })

    await withApi(async (calls) => {
      await routeUpdate('t', callback(305, `${CB.fbRotPrefix}1`), deps)
      expect(await store.load(305)).toMatchObject({ fallbackRow: 10, fallbackQ: 1 })
      expect(calls.some((c) => c.method === 'editMessageReplyMarkup')).toBe(true)
    })

    await withApi(async (calls) => {
      await routeUpdate('t', callback(305, `${CB.fbColPrefix}0`), deps)
      expect(calls.some((c) => c.method === 'answerCallbackQuery')).toBe(true)
      expect(calls.some((c) => String(c.body.text).includes('Принято') || String(c.body.text).includes('нарушает правило'))).toBe(true)
      const after = await store.load(305)
      expect(after?.fallbackRow).toBeNull()
      expect(after?.fallbackQ).toBe(0)
    })
  })
})
