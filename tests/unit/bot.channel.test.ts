// ── Канал PuzzleStow и deep links (фаза A4): чистые функцииWithout сети ──────
// Проверяются: три формата постов, разбор /start <payload>, ответ из канонической
// геометрии и сохранение источника в сессии через inline-кнопку.

import { describe, expect, it } from 'vitest'
import {
  dailyPost,
  figurePost,
  formatStartPayload,
  initialPosts,
  parseStartPayload,
  payloadAnswer,
  reviewPost,
} from '../../bot/channel.ts'
import { renderChannelImage } from '../../bot/channelArt.ts'
import { loadFigures } from '../../bot/figures.ts'
import { routeUpdate } from '../../bot/handlers.ts'
import { t, type Lang } from '../../bot/i18n.ts'
import { CB, channelSourceKeyboard, parseCallback } from '../../bot/keyboards.ts'
import { deserializeSession, MemorySessionStore, serializeSession } from '../../bot/sessionStore.ts'
import { MemoryTopicStore } from '../../bot/topics.ts'

describe('channel posts (phase A4)', () => {
  const figures = loadFigures()

  it('builds six unique posts of all three formats', () => {
    const posts = initialPosts(figures, 'ru')
    expect(posts.map((p) => p.kind)).toEqual(['daily', 'review', 'figure', 'daily', 'review', 'figure'])
    expect(new Set(posts.map((p) => p.deepLink)).size).toBe(6)
    for (const post of posts) {
      expect(post.text).not.toMatch(/\{[a-z]+\}/)
      expect(post.keyboard.inline_keyboard[0][0]).toMatchObject({
        text: t('ru', 'channelOpenBot'),
        url: post.deepLink,
      })
      expect(post.keyboard.inline_keyboard[1][0]).toMatchObject({
        text: t('ru', 'channelDiscuss'),
        url: 'https://t.me/puzzlestow_chat',
      })
    }
  })

  it('daily answer is taken from the canonical figure, not invented', () => {
    const post = dailyPost(7, figures, 'ru') // F07 — квадрат 2×2
    expect(post.deepLink).toBe('https://t.me/puzzlestow_bot?start=daily_7')
    expect(post.text).toContain('07')
    expect(payloadAnswer({ kind: 'daily', id: 7 }, figures, 'ru')).toBe('У фигуры 07 — 4 клетки.')
  })

  it('figure of the week uses real orientation count', () => {
    const square = figurePost(7, figures, 'ru')
    const mono = figurePost(16, figures, 'ru')
    expect(square.text).toContain('Поворотов: 1')
    expect(mono.text).toContain('Поворотов: 1')
  })

  it('review cards quote the canon and reject unknown ids', () => {
    expect(reviewPost(1, 'ru').text).toContain('Опора обязательна')
    expect(() => reviewPost(0, 'ru')).toThrow()
    expect(() => reviewPost(99, 'ru')).toThrow()
  })

  it('parses deep links only in the documented shape', () => {
    expect(parseStartPayload('/start daily_128')).toEqual({ kind: 'daily', id: 128 })
    expect(parseStartPayload('/start review_2')).toEqual({ kind: 'review', id: 2 })
    expect(parseStartPayload('/start fig_16')).toEqual({ kind: 'figure', id: 16 })
    expect(formatStartPayload({ kind: 'figure', id: 16 })).toBe('fig_16')
    expect(parseStartPayload('/start')).toBeNull()
    expect(parseStartPayload('/start weekly_1')).toBeNull()
    expect(parseStartPayload('/start daily_0')).toBeNull()
  })

  it('localises every post format', () => {
    for (const lang of ['ru', 'be', 'en'] as const) {
      for (const post of initialPosts(figures, lang as Lang)) {
        expect(post.text).not.toMatch(/\{[a-zA-Z]+\}/)
        expect(post.keyboard.inline_keyboard[0][0].text).toBe(t(lang, 'channelOpenBot'))
      }
    }
  })

  it('keeps geometry out of the caption — the post carries a PNG', () => {
    for (const lang of ['ru', 'be', 'en'] as const) {
      for (const post of initialPosts(figures, lang as Lang)) {
        expect(post.text).not.toMatch(/[┌┐└┘│─■·]/)
        expect(post.text).not.toContain('{shape}')
      }
    }
  })

  it('renders a valid 760×520 PNG for every post format and language', () => {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10]
    const seen = new Set<string>()
    for (const lang of ['ru', 'be', 'en'] as const) {
      for (const post of initialPosts(figures, lang as Lang)) {
        const png = renderChannelImage(post.payload, figures, lang as Lang)
        expect([...png.slice(0, 8)]).toEqual(signature)
        // IHDR: width/height are big-endian at offsets 16 and 20.
        const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
        expect(view.getUint32(16)).toBe(760)
        expect(view.getUint32(20)).toBe(520)
        expect(png.length).toBeGreaterThan(100_000)
        seen.add(`${post.payload.kind}_${post.payload.id}_${lang}`)
      }
    }
    expect(seen.size).toBe(18)
  })

  it('draws a different picture for different payloads', () => {
    const daily = renderChannelImage({ kind: 'daily', id: 7 }, figures, 'ru')
    const review = renderChannelImage({ kind: 'review', id: 1 }, figures, 'ru')
    expect(Buffer.from(daily).equals(Buffer.from(review))).toBe(false)
    expect(() => renderChannelImage({ kind: 'review', id: 99 }, figures, 'ru')).toThrow()
  })
})

describe('deep link routing (phase A4)', () => {
  interface ApiCall { method: string; body: Record<string, unknown> }

  async function withApi<T>(run: (calls: ApiCall[]) => Promise<T>): Promise<T> {
    const calls: ApiCall[] = []
    let nextThread = 100
    const original = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = String(input).split('/').pop() ?? ''
      const raw = init?.body
      const body = typeof raw === 'string'
        ? (JSON.parse(raw) as Record<string, unknown>)
        : raw instanceof FormData
          ? Object.fromEntries(
            [...raw.entries()].map(([key, value]) => [
              key,
              value instanceof Blob ? `blob:${value.size}` : value,
            ]),
          )
          : {}
      calls.push({ method, body })
      if (method === 'createForumTopic') {
        return new Response(JSON.stringify({
          ok: true,
          result: { message_thread_id: nextThread++, name: body.name, icon_color: body.icon_color },
        }), { status: 200 })
      }
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 })
    }) as typeof fetch
    try {
      return await run(calls)
    } finally {
      globalThis.fetch = original
    }
  }

  const update = (chatId: number, text: string, threadId?: number) => ({
    update_id: 1,
    message: {
      message_id: 3,
      chat: { id: chatId },
      from: { language_code: 'ru' },
      text,
      ...(threadId == null ? {} : { message_thread_id: threadId }),
    },
  })

  it('sends the answer into the content topic and offers a play button', async () => {
    const deps = { figures: loadFigures(), store: new MemorySessionStore(), topics: new MemoryTopicStore() }
    await withApi(async (calls) => {
      await routeUpdate('t', update(301, '/start daily_7'), deps)
      const answer = calls.find((c) => c.method === 'sendMessage' && String(c.body.text).includes('У фигуры 07'))
      expect(answer).toBeDefined()
      expect(answer!.body.message_thread_id).toBe(101) // «Задача дня»
      expect(JSON.stringify(answer!.body.reply_markup)).toContain('a:ps:daily_7')
    })
  })

  it('records the channel source in the game session', async () => {
    const deps = { figures: loadFigures(), store: new MemorySessionStore(), topics: new MemoryTopicStore() }
    await withApi(async () => {
      await routeUpdate('t', update(302, '/start review_1'), deps)
    })
    await withApi(async (calls) => {
      await routeUpdate('t', {
        update_id: 2,
        callback_query: {
          id: 'cb1',
          from: { language_code: 'ru' },
          data: 'a:ps:review_1',
          message: { message_id: 4, chat: { id: 302 }, message_thread_id: 102 },
        },
      }, deps)
      const gameMessages = calls.filter((c) => c.method === 'sendMessage' || c.method === 'sendRichMessage')
      expect(gameMessages.length).toBeGreaterThan(0)
      expect(gameMessages.every((c) => c.body.message_thread_id === 100)).toBe(true)
    })
    const session = await deps.store.load(302)
    expect(session?.startSource).toBe('review_1')
  })

  it('parses the source button and rejects garbage', () => {
    expect(parseCallback(`${CB.playSourcePrefix}daily_7`)).toEqual({ kind: 'play', source: 'daily_7' })
    expect(parseCallback(`${CB.playSourcePrefix}bad`)).toEqual({ kind: 'unknown' })
    expect(channelSourceKeyboard('ru', 'daily_7').inline_keyboard[0][0].callback_data).toBe('a:ps:daily_7')
  })

  it('round-trips startSource through the session store', () => {
    const figures = loadFigures()
    const session = {
      chatId: 9,
      lang: 'ru' as const,
      rows: 11,
      difficulty: 'easy' as const,
      you: { filled: new Set<string>(), available: new Map(figures.map((f) => [f.id, f])), score: 0, pieces: [] },
      opp: { filled: new Set<string>(), available: new Map(figures.map((f) => [f.id, f])), score: 0, pieces: [] },
      phase: 'you_order' as const,
      pendingForBot: null,
      pendingForYou: null,
      pendingBotFairPlay: null,
      cargoPanelMessageId: null,
      fallbackRow: null,
      fallbackQ: 0,
      awaitingSince: null,
      matches: { self: null, opponent: null },
      lastGivenToYou: null,
      startSource: 'fig_16',
      winner: null,
    }
    expect(deserializeSession(serializeSession(session))?.startSource).toBe('fig_16')
  })
})
