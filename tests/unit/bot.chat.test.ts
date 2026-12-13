// ── Чат обсуждения @puzzlestow_chat ──────────────────────────────────────────
// Группа — не партия: бот читает нотацию, даёт ссылку в личку и не создаёт
// сессию. Кнопки только URL, иначе callback из чата уйдёт в игровой роутер.

import { describe, expect, it } from 'vitest'
import { routeUpdate } from '../../bot/handlers.ts'
import { t } from '../../bot/i18n.ts'
import { loadFigures } from '../../bot/figures.ts'
import { MemorySessionStore } from '../../bot/sessionStore.ts'

interface ApiCall { method: string; body: Record<string, unknown> }

async function withApi<T>(run: (calls: ApiCall[]) => Promise<T>): Promise<T> {
  const calls: ApiCall[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = String(input).split('/').pop() ?? ''
    const raw = init?.body
    const body = typeof raw === 'string'
      ? (JSON.parse(raw) as Record<string, unknown>)
      : raw instanceof FormData
        ? Object.fromEntries([...raw.entries()].map(([key, value]) => [key, value instanceof Blob ? `blob:${value.size}` : value]))
        : {}
    calls.push({ method, body })
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 })
  }) as typeof fetch
  try {
    return await run(calls)
  } finally {
    globalThis.fetch = original
  }
}

function groupUpdate(text: string, type = 'supergroup') {
  return {
    update_id: 1,
    message: {
      message_id: 10,
      chat: { id: -1001234, type },
      from: { id: 42, first_name: 'Sergey', language_code: 'ru' },
      text,
    },
  }
}

function deps(store: MemorySessionStore) {
  return { figures: loadFigures(), store }
}

function texts(calls: ApiCall[]): string[] {
  return calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
}

describe('discussion chat', () => {
  it('welcomes with URL-only buttons and keeps no game session', async () => {
    const store = new MemorySessionStore()
    await withApi(async (calls) => {
      await routeUpdate('token', groupUpdate('/start'), deps(store))
      expect(texts(calls)).toEqual([t('ru', 'chatWelcome')])
      const markup = calls[0].body.reply_markup as { inline_keyboard: { callback_data?: string; url?: string }[][] }
      const buttons = markup.inline_keyboard.flat()
      expect(buttons.length).toBeGreaterThan(0)
      expect(buttons.every((b) => typeof b.url === 'string' && b.callback_data == null)).toBe(true)
    })
    expect(await store.load(-1001234)).toBeNull()
  })

  it('answers /rules and /help in the chat', async () => {
    await withApi(async (calls) => {
      await routeUpdate('token', groupUpdate('/rules'), deps(new MemorySessionStore()))
      await routeUpdate('token', groupUpdate('/help'), deps(new MemorySessionStore()))
      expect(texts(calls)[0]).toContain('Опора')
      expect(texts(calls)[1]).toBe(t('ru', 'chatHelp'))
    })
  })

  it('reads a valid notation and names both reference points', async () => {
    await withApi(async (calls) => {
      await routeUpdate('token', groupUpdate('24e10f12'), deps(new MemorySessionStore()))
      const answer = texts(calls)[0]
      expect(answer).toContain('F24')
      expect(answer).toContain('E10')
      expect(answer).toContain('F12')
      expect(answer).not.toMatch(/\{[a-zA-Z]+\}/)
    })
  })

  it('explains swapped points instead of staying silent', async () => {
    await withApi(async (calls) => {
      await routeUpdate('token', groupUpdate('24f10e12'), deps(new MemorySessionStore()))
      expect(texts(calls)[0]).toContain('24E10F12')
    })
  })

  it('ignores ordinary chat but explains an unknown figure id', async () => {
    await withApi(async (calls) => {
      await routeUpdate('token', groupUpdate('Привет всем'), deps(new MemorySessionStore()))
      expect(calls).toHaveLength(0)
    })
    await withApi(async (calls) => {
      await routeUpdate('token', groupUpdate('99e10f12'), deps(new MemorySessionStore()))
      expect(texts(calls)).toEqual([t('ru', 'chatNotationUnknown', { hint: t('ru', 'moveCardNotation') })])
    })
  })

  it('greets when the bot is added to a group', async () => {
    const update = {
      update_id: 2,
      my_chat_member: {
        chat: { id: -1001234, type: 'group' },
        from: { id: 42, language_code: 'ru' },
        new_status: 'member',
      },
    }
    await withApi(async (calls) => {
      await routeUpdate('token', update as never, deps(new MemorySessionStore()))
      expect(texts(calls)).toEqual([t('ru', 'chatJoined')])
    })
  })

  it('does not react to being removed', async () => {
    const update = {
      update_id: 3,
      my_chat_member: { chat: { id: -1001234, type: 'group' }, new_status: 'kicked' },
    }
    await withApi(async (calls) => {
      await routeUpdate('token', update as never, deps(new MemorySessionStore()))
      expect(calls).toHaveLength(0)
    })
  })
})
