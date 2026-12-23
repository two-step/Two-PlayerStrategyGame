// ── «Разбор» в финале бота: файл партии для сайта (Practice) ─────────────────
// Проверяется: сборка `puzzlestow-match-bundle` из двух канонических записей
// сессии, кнопка «Разбор» в финальной клавиатуре, отправка документа в тему
// «Разборы» (и в текущую тему без тем), переход на сайт и защита от устаревшей
// кнопки. Сеть подменяется fetch-моком, multipart читается целиком.

import { describe, expect, it } from 'vitest'
import { loadFigures } from '../../bot/figures.ts'
import { t, type Lang } from '../../bot/i18n.ts'
import { routeUpdate } from '../../bot/handlers.ts'
import { MemorySessionStore } from '../../bot/sessionStore.ts'
import { MemoryTopicStore } from '../../bot/topics.ts'
import { buildReviewBundle, reviewDate, reviewDocumentText, reviewFileName } from '../../bot/review.ts'
import { BOT_TOPIC_URL, CB, SITE_URL, finalKeyboard, parseCallback } from '../../bot/keyboards.ts'
import { createSession, enginePlaces, playerPlaces, type BotSession } from '../../bot/game.ts'
import type { OpponentEngine } from '../../src/engine/opponentEngine.ts'
import { verify } from '../../src/lib/matchlog/core.ts'
import { buildReviewTimeline, parseReviewGameText } from '../../src/lib/matchlog/review.ts'

interface ApiCall {
  method: string
  body: Record<string, unknown>
}

/** Bot API: JSON и multipart; у Blob читаем содержимое — это и есть файл разбора. */
async function readBody(init?: RequestInit): Promise<Record<string, unknown>> {
  const raw = init?.body
  if (!raw) return {}
  if (typeof raw === 'string') return JSON.parse(raw) as Record<string, unknown>
  if (raw instanceof FormData) {
    const out: Record<string, unknown> = {}
    for (const [key, value] of raw.entries()) {
      if (value instanceof Blob) {
        out[key] = {
          text: await value.text(),
          name: value instanceof File ? value.name : '',
          type: value.type,
        }
      } else {
        out[key] = value
      }
    }
    return out
  }
  return {}
}

async function withApi<T>(run: (calls: ApiCall[]) => Promise<T>): Promise<T> {
  const calls: ApiCall[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = String(input).split('/').pop() ?? ''
    calls.push({ method, body: await readBody(init) })
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 })
  }) as typeof fetch
  try {
    return await run(calls)
  } finally {
    globalThis.fetch = original
  }
}

/** A finished bot game with one move per container (both canonical records valid). */
function playedSession(chatId: number, lang: Lang = 'ru'): BotSession {
  const figures = loadFigures()
  const session = createSession(chatId, lang, figures, 'easy', true)
  const engine: OpponentEngine = {
    difficulty: 'easy',
    targetWinRate: 0,
    chooseFigureToRequest: () => ({ kind: 'pass', message: '' }),
    decidePlacement: () => ({ kind: 'place', cells: [[10, 0], [10, 1]], message: '' }),
    respondToFairPlay: () => ({ kind: 'fair_play_response', approve: true, message: '' }),
  }
  session.pendingForBot = figures.find((f) => f.id === 2)!
  const botMove = enginePlaces(session, engine)
  if (botMove.kind !== 'placed') throw new Error(`unexpected bot outcome: ${botMove.kind}`)
  session.pendingForYou = figures.find((f) => f.id === 1)!
  const playerMove = playerPlaces(session, [[[10, 2]]])
  if (playerMove.kind !== 'placed') throw new Error(`unexpected player outcome: ${playerMove.kind}`)
  session.phase = 'over'
  session.winner = 'you'
  return session
}

const pressReview = (chatId: number, threadId?: number) => ({
  update_id: 1,
  callback_query: {
    id: 'cb-review',
    data: CB.review,
    from: { language_code: 'ru' },
    message: {
      message_id: 5,
      chat: { id: chatId },
      ...(threadId == null ? {} : { message_thread_id: threadId }),
    },
  },
})

describe('review bundle (bot/review.ts)', () => {
  it('builds a Practice bundle from the two canonical records', () => {
    const session = playedSession(501)
    const bundle = buildReviewBundle(session.matches)
    expect(bundle).not.toBeNull()
    expect(bundle).toMatchObject({
      format: 'puzzlestow-match-bundle',
      version: 1,
      supported: true,
      boardRows: 11,
    })
    expect(bundle!.self.id).toBe(bundle!.opponent.id)
    expect(verify(bundle!.self, { figures: loadFigures() }).ok).toBe(true)
    expect(verify(bundle!.opponent, { figures: loadFigures() }).ok).toBe(true)

    const fileName = reviewFileName(bundle!)
    expect(fileName).toMatch(/^puzzlestow-bot-\d{4}-\d{2}-\d{2}\.json$/)
    expect(fileName).toContain(reviewDate(bundle!))
    expect(reviewDate(bundle!)).toBe(session.matches.self!.createdAt.slice(0, 10))

    const parsed = parseReviewGameText(reviewDocumentText(bundle!))
    expect(parsed.kind).toBe('bundle')
    if (parsed.kind !== 'bundle') throw new Error('expected a bundle')
    const timeline = buildReviewTimeline(parsed.self, parsed.opponent)
    expect(timeline).toHaveLength(2)
    expect(timeline.map((m) => m.side)).toEqual(['opponent', 'self'])
  })

  it('returns null without canonical records or without any moves', () => {
    expect(buildReviewBundle({ self: null, opponent: null })).toBeNull()
    const session = createSession(502, 'ru', loadFigures(), 'easy', true)
    expect(buildReviewBundle(session.matches)).toBeNull() // no moves yet
  })
})

describe('final keyboard: review button', () => {
  it('offers «Разбор» next to rematch and parses its callback', () => {
    for (const lang of ['ru', 'be', 'en'] as const) {
      const kb = finalKeyboard(lang)
      expect(kb.inline_keyboard[0][0]).toMatchObject({ callback_data: CB.review })
      expect(kb.inline_keyboard[0][0].text).toBe(t(lang, 'btnReview'))
      expect(kb.inline_keyboard[0][1]).toMatchObject({ callback_data: CB.again, style: 'primary' })
    }
    expect(parseCallback(CB.review)).toEqual({ kind: 'review' })
  })

  it('has review strings in RU, BE and EN without leftover placeholders', () => {
    for (const lang of ['ru', 'be', 'en'] as const) {
      for (const key of ['btnReview', 'btnOpenSite', 'btnOpenReviewTopic', 'reviewSentToTopic', 'reviewUnavailable', 'reviewStale']) {
        const value = t(lang, key)
        expect(value).not.toBe(key)
        expect(value.length).toBeGreaterThan(1)
        expect(value).not.toMatch(/\{[a-zA-Z]+\}/)
      }
      const caption = t(lang, 'reviewCaption', { date: '2026-12-14' })
      expect(caption).toContain('2026-12-14')
      expect(caption).not.toMatch(/\{[a-zA-Z]+\}/)
      expect(caption).toMatch(/Practice|Тренировка|Трэніроўка/)
    }
  })
})

describe('pressing «Разбор» in the final card', () => {
  it('sends the bundle document to the Reviews topic and points to it from the game topic', async () => {
    const store = new MemorySessionStore()
    const topics = new MemoryTopicStore()
    await store.save(playedSession(511))
    await topics.save(511, { game: 100, daily: 101, review: 102 })
    await withApi(async (calls) => {
      await routeUpdate('t', pressReview(511, 100), { figures: loadFigures(), store, topics })

      const docs = calls.filter((c) => c.method === 'sendDocument')
      expect(docs).toHaveLength(1)
      const doc = docs[0].body
      expect(doc.message_thread_id).toBe('102')
      const file = doc.document as { text: string; name: string; type: string }
      expect(file.name).toMatch(/^puzzlestow-bot-\d{4}-\d{2}-\d{2}\.json$/)
      expect(file.type).toBe('application/json')
      expect(String(doc.caption)).toContain('Разбор партии')
      expect(String(doc.caption)).toContain('Загрузить партию для разбора')
      expect(JSON.stringify(doc.reply_markup)).toContain(SITE_URL)

      // Файл — настоящий bundle: сайт откроет его в Practice без правок.
      const parsed = parseReviewGameText(file.text)
      expect(parsed.kind).toBe('bundle')
      if (parsed.kind !== 'bundle') throw new Error('expected a bundle')
      expect(verify(parsed.self, { figures: loadFigures() }).ok).toBe(true)
      expect(verify(parsed.opponent, { figures: loadFigures() }).ok).toBe(true)
      expect(buildReviewTimeline(parsed.self, parsed.opponent)).toHaveLength(2)

      const hint = calls.find((c) => c.method === 'sendMessage')
      expect(hint).toBeDefined()
      expect(String(hint!.body.text)).toContain('Разбор отправлен в тему «Разборы»')
      expect(hint!.body.message_thread_id).toBe(100)
      expect(JSON.stringify(hint!.body.reply_markup)).toContain(`${BOT_TOPIC_URL}102`)
    })
  })

  it('sends the bundle into the current chat when topics are off', async () => {
    const store = new MemorySessionStore()
    await store.save(playedSession(512, 'en'))
    await withApi(async (calls) => {
      await routeUpdate('t', pressReview(512), { figures: loadFigures(), store })

      const docs = calls.filter((c) => c.method === 'sendDocument')
      expect(docs).toHaveLength(1)
      expect(docs[0].body.message_thread_id).toBeUndefined()
      expect(String(docs[0].body.caption)).toContain('Game review')
      expect(String(docs[0].body.caption)).toContain('Practice')
      expect(JSON.stringify(docs[0].body.reply_markup)).toContain(SITE_URL)
      expect(calls.some((c) => c.method === 'sendMessage')).toBe(false)
    })
  })

  it('answers «no moves» when a fresh game replaced the finished one', async () => {
    const store = new MemorySessionStore()
    await store.save(createSession(513, 'ru', loadFigures(), 'easy', true))
    await withApi(async (calls) => {
      await routeUpdate('t', pressReview(513), { figures: loadFigures(), store })
      expect(calls.some((c) => c.method === 'sendDocument')).toBe(false)
      const texts = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
      expect(texts.some((text) => text.includes('нет записанных ходов'))).toBe(true)
    })
  })

  it('sends an intermediate review file mid-game via /review', async () => {
    const store = new MemorySessionStore()
    const session = playedSession(516, 'ru')
    session.phase = 'you_order'
    await store.save(session)
    await withApi(async (calls) => {
      await routeUpdate('t', { update_id: 1, message: { message_id: 9, chat: { id: 516 }, from: { language_code: 'ru' }, text: '/review' } }, { figures: loadFigures(), store })
      const docs = calls.filter((c) => c.method === 'sendDocument')
      expect(docs).toHaveLength(1)
      const file = docs[0].body.document as { text: string; name: string }
      expect(parseReviewGameText(file.text).kind).toBe('bundle')
    })
  })

  it('answers «no moves» when the finished game has nothing to review', async () => {
    const store = new MemorySessionStore()
    const session = createSession(514, 'ru', loadFigures(), 'easy', true)
    session.phase = 'over'
    session.winner = 'opp'
    await store.save(session)
    await withApi(async (calls) => {
      await routeUpdate('t', pressReview(514), { figures: loadFigures(), store })
      expect(calls.some((c) => c.method === 'sendDocument')).toBe(false)
      const texts = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
      expect(texts.some((text) => text.includes('нет записанных ходов'))).toBe(true)
    })
  })

  it('keeps the finished session in the store after the final card, so review works later', async () => {
    const store = new MemorySessionStore()
    const figures = loadFigures()
    const session = createSession(515, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 2)!
    await store.save(session)
    await withApi(async () => {
      await routeUpdate(
        't',
        { update_id: 1, message: { message_id: 7, chat: { id: 515 }, from: { language_code: 'ru' }, text: 'пас' } },
        { figures, store },
      )
    })
    const saved = await store.load(515)
    expect(saved?.phase).toBe('over')
    expect(saved?.matches.self).not.toBeNull()
  })
})
