import { describe, expect, it } from 'vitest'
import { cellKey } from '../../src/engine/rules.ts'
import { createSession } from '../../bot/game.ts'
import { loadFigures } from '../../bot/figures.ts'
import { CB } from '../../bot/keyboards.ts'
import { MemorySessionStore } from '../../bot/sessionStore.ts'
import {
  moveCard,
  renderBoardHtml,
  renderFigureHtml,
  renderFigureWithDots,
} from '../../bot/moveCard.ts'
import { routeUpdate } from '../../bot/handlers.ts'

const figures = loadFigures()

describe('move card (rich fallback for HTML widgets)', () => {
  it('draws both lined containers with aligned 0…14 labels below', () => {
    const session = createSession(401, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 19)!
    session.you.filled.add(cellKey(10, 0)) // A0 — слева внизу
    session.opp.filled.add(cellKey(10, 1))

    const card = moveCard(session)
    const html = card.rich_message.html

    expect(html.match(/<table bordered compact>/g)).toHaveLength(3) // ты, соперник, фигура
    expect(html).not.toContain('<pre')
    expect(html).toContain('<b>Твой контейнер</b>')
    expect(html).toContain('<b>Контейнер соперника</b>')
    expect(html).toContain('<td align="center">0</td>')
    expect(html).toContain('<td align="center">14</td>')
    expect(html).toContain('<td align="center"><b>K</b></td>')
    expect(html).toContain('<td align="center"><b>A</b></td>')

    const aRow = html.split('<tr>').find((row) => row.includes('<b>A</b>')) ?? ''
    expect(aRow.match(/<td/g)).toHaveLength(16)
    expect(aRow.startsWith('<td align="center"><b>■</b></td>')).toBe(true)

    const headerRow = html.split('<tr>').find((row) => row.includes('>14<')) ?? ''
    expect(headerRow.match(/<td/g)).toHaveLength(16)
    expect(headerRow.startsWith('<td align="center">0</td>')).toBe(true)
    expect(html.indexOf('>14<')).toBeGreaterThan(html.indexOf('<b>A</b>'))

    expect(card.fallback).toContain('Твой контейнер')
    expect(card.fallback).toContain('Контейнер соперника')
    expect(card.fallback).toContain(' 0 ')
    expect(card.fallback).toContain('10 11 12 13 14')
    expect(card.fallback).toMatch(/^■·············· A$/m)
    expect(card.fallback).toContain('A0 — вход слева внизу')
    expect(card.fallback).toContain('24B14A11')
  })

  it('renders F19 as a bold shape with both reference dots', () => {
    const figure = figures.find((f) => f.id === 19)!

    expect(renderFigureWithDots(figure)).toBe('··2\n■■■\n1·■')

    const html = renderFigureHtml(figure)
    expect(html).toContain('<table bordered compact>')
    expect(html.match(/<b>■<\/b>/g)).toHaveLength(4)
    expect(html).toContain('<b>1</b>')
    expect(html).toContain('<b>2</b>')
    expect(html).not.toContain('<pre')
    expect(html.split('<tr>')).toHaveLength(4) // <table>, 3 строки
  })

  it('draws a 15×10 container for older ranks', () => {
    const html = renderBoardHtml(new Set<string>(), 10)

    expect(html).not.toContain('<b>K</b>')
    expect(html).toContain('<b>J</b>')
    expect(html).toContain('<b>A</b>')
    expect(html.match(/<tr>/g)).toHaveLength(11) // шапка + 10 строк
    expect(html).toContain('<b>◄</b>')
  })

  it('falls back to a rich move card and never publishes a cargo panel', async () => {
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
      expect(rich[0].body.rich_message).toMatchObject({
        html: expect.stringContaining('<table bordered compact>'),
      })
      expect(calls.some((c) => c.method === 'sendMessage' && String(c.body.text ?? '').includes('📦'))).toBe(false)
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
