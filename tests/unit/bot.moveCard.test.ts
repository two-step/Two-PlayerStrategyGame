import { describe, expect, it } from 'vitest'
import { cellKey } from '../../src/engine/rules.ts'
import { createSession } from '../../bot/game.ts'
import { loadFigures } from '../../bot/figures.ts'
import { CB } from '../../bot/keyboards.ts'
import { MemorySessionStore } from '../../bot/sessionStore.ts'
import { moveCard, renderFigureWithDots } from '../../bot/moveCard.ts'
import { routeUpdate } from '../../bot/handlers.ts'

const figures = loadFigures()

describe('move card (rich fallback for HTML widgets)', () => {
  it('keeps the canonical board orientation and explains two-dot notation', () => {
    const session = createSession(401, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 24)!
    session.you.filled.add(cellKey(10, 0)) // A0 — слева внизу

    const card = moveCard(session)
    const board = card.rich_message.blocks.find((b) => b.type === 'pre')?.text ?? ''

    expect(board.split('\n')[0]).toBe('   012345678901234')
    expect(board).toContain('K  ···············')
    expect(board).toMatch(/A {2}▪··············/)
    expect(board).toContain('вход ▸ A0')
    expect(card.fallback).toContain('24B14A11')
    expect(card.fallback).toContain('F24')
    expect(card.rich_message.blocks.some((b) => b.type === 'footer')).toBe(true)
  })

  it('marks the two reference dots on the cargo shape', () => {
    const figure = figures.find((f) => f.id === 24)!
    const shape = renderFigureWithDots(figure)
    expect(shape).toContain('1')
    expect(shape).toContain('2')
    expect(shape).toContain('▪')
  })

  it('falls back to a rich move card when Telegram rejects sendWidget', async () => {
    const store = new MemorySessionStore()
    const session = createSession(402, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 1)!
    await store.save(session)

    const calls: { method: string; body: Record<string, unknown> }[] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = String(input).split('/').pop() ?? ''
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
      calls.push({ method, body })
      const result = method === 'sendWidget'
        ? { ok: false, description: 'Bad Request: INPUT_MEDIA_WIDGET_NOT_ALLOWED' }
        : { ok: true, result: { message_id: 424 } }
      return new Response(JSON.stringify(result), { status: 200 })
    }) as typeof fetch

    try {
      const resume = {
        update_id: 1,
        callback_query: {
          id: 'cb',
          data: CB.resume,
          from: { language_code: 'ru' },
          message: { message_id: 7, chat: { id: 402 } },
        },
      }
      await routeUpdate('t', resume, { figures, store, widgets: true })

      expect(calls.some((c) => c.method === 'sendWidget')).toBe(true)
      const rich = calls.filter((c) => c.method === 'sendRichMessage')
      expect(rich).toHaveLength(1)
      expect(rich[0].body.rich_message).toMatchObject({ blocks: expect.any(Array) })
      expect((await store.load(402))?.moveCardMessageId).toBe(424)

      calls.length = 0
      await routeUpdate('t', resume, { figures, store, widgets: true })
      expect(calls.some((c) => c.method === 'sendWidget')).toBe(false)
      expect(calls.some((c) => c.method === 'sendRichMessage')).toBe(false)
      expect(calls.some((c) => c.method === 'editMessageText' && c.body.rich_message)).toBe(true)
    } finally {
      globalThis.fetch = original
    }
  })
})
