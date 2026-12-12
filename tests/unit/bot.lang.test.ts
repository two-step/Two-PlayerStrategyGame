// ── Тесты переключателя языка /lang (RU / BY / EN) ───────────────────────────
// Проверяем: явный выбор перекрывает language_code, живёт вне партии, меняет
// язык уже идущей партии без рестарта и не сдвигает таймер ожидания хода.

import { describe, expect, it } from 'vitest'
import { loadFigures } from '../../bot/figures.ts'
import { createSession, markAwaiting } from '../../bot/game.ts'
import { routeUpdate } from '../../bot/handlers.ts'
import { localizeReason, t } from '../../bot/i18n.ts'
import { CB, langKeyboard, parseCallback } from '../../bot/keyboards.ts'
import { MemoryLangStore } from '../../bot/langStore.ts'
import { MemorySessionStore } from '../../bot/sessionStore.ts'

interface ApiCall {
  method: string
  body: Record<string, unknown>
}

async function withFetch<T>(run: (calls: ApiCall[]) => Promise<T>): Promise<T> {
  const calls: ApiCall[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = String(input).split('/').pop() ?? ''
    // Карточки уходят multipart: FormData читаем как поля, а не как JSON.
    const raw = init?.body
    const body = !raw
      ? {}
      : typeof raw === 'string'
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
    return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), { status: 200 })
  }) as typeof fetch
  try {
    return await run(calls)
  } finally {
    globalThis.fetch = original
  }
}

const text = (value: string, chatId = 404, languageCode = 'ru') => ({
  update_id: 1,
  message: { message_id: 7, chat: { id: chatId }, from: { language_code: languageCode }, text: value },
})

const press = (data: string, chatId = 404, languageCode = 'ru') => ({
  update_id: 2,
  callback_query: {
    id: 'cb-lang',
    data,
    from: { language_code: languageCode },
    message: { message_id: 9, chat: { id: chatId } },
  },
})

describe('language switch', () => {
  it('builds RU/BY/EN keyboard and parses its callbacks', () => {
    const kb = langKeyboard('ru')
    expect(kb.inline_keyboard[0].map((b) => b.callback_data)).toEqual([
      `${CB.langPrefix}ru`,
      `${CB.langPrefix}be`,
      `${CB.langPrefix}en`,
    ])
    expect(parseCallback(`${CB.langPrefix}en`)).toEqual({ kind: 'langSet', lang: 'en' })
    expect(parseCallback(`${CB.langPrefix}xx`)).toEqual({ kind: 'unknown' })
    expect(parseCallback(CB.langOpen)).toEqual({ kind: 'langOpen' })
  })

  it('/lang offers the keyboard without starting a game', async () => {
    const store = new MemorySessionStore()
    const langs = new MemoryLangStore()
    await withFetch(async (calls) => {
      await routeUpdate('t', text('/lang'), { figures: loadFigures(), store, langs })
      const sent = calls.find((c) => c.method === 'sendMessage')
      expect(sent?.body.text).toBe(t('ru', 'langPrompt'))
      expect(sent?.body.reply_markup).toEqual(langKeyboard('ru'))
    })
    expect(await store.load(404)).toBeNull()
  })

  it('pressing EN changes an active session language without restarting it', async () => {
    const store = new MemorySessionStore()
    const langs = new MemoryLangStore()
    const figures = loadFigures()
    const session = createSession(404, 'ru', figures, 'easy', true)
    session.phase = 'you_order'
    markAwaiting(session)
    const awaiting = session.awaitingSince
    await store.save(session)

    await withFetch(async (calls) => {
      await routeUpdate('t', press(`${CB.langPrefix}en`), { figures, store, langs })
      expect(calls.some((c) => c.method === 'editMessageText')).toBe(true)
      expect(calls.some((c) => c.method === 'answerCallbackQuery')).toBe(true)
      const sent = calls
        .filter((c) => c.method === 'sendMessage' || c.method === 'sendPhoto')
        .map((c) => String(c.body.text ?? c.body.caption ?? ''))
      expect(sent.some((value) => value.includes('Order my cargo'))).toBe(true)
      expect(sent.some((value) => value.includes('Заказывай мне груз'))).toBe(false)
    })

    const after = await store.load(404)
    expect(after?.lang).toBe('en')
    expect(after?.phase).toBe('you_order') // та же точка партии
    expect(after?.awaitingSince).toBe(awaiting) // таймер не обнулился
    expect(await langs.load(404)).toBe('en')
  })

  it('explicit choice overrides Telegram language_code in later updates', async () => {
    const store = new MemorySessionStore()
    const langs = new MemoryLangStore()
    await langs.save(404, 'be')
    await withFetch(async (calls) => {
      await routeUpdate('t', text('/rules', 404, 'en'), { figures: loadFigures(), store, langs })
      const sent = calls.find((c) => c.method === 'sendMessage')
      expect(String(sent?.body.text)).toBe(t('be', 'rules'))
    })
  })
})

describe('localized rejection reasons (engine strings are English)', () => {
  const noSupport = 'No support — this placement doesn’t rest on the floor or on any existing piece anywhere'

  it('maps the engine reason to the player language', () => {
    expect(localizeReason('ru', noSupport)).toBe('Нет опоры — фигура не стоит ни на полу, ни на уже уложенном грузе.')
    expect(localizeReason('be', noSupport)).toContain('Няма апоры')
    expect(localizeReason('en', noSupport)).toContain('No support')
  })

  it('localizes the width-specific delivery reason (rules 04/05)', () => {
    const reason = 'Cargo can’t reach this spot — this figure needs a 2-cell-wide passage and none reaches here (or a step taller than 3 cells blocks the path)'
    const ru = localizeReason('ru', reason)
    expect(ru).toContain('нельзя развернуть на месте установки')
    expect(ru).toContain('шириной 2 кл.')
    expect(localizeReason('be', reason)).toContain('нельга развярнуць на месцы ўстаноўкі')
    expect(localizeReason('en', reason)).toContain('cannot be turned at the destination')
    expect(ru).not.toBe('Ход нарушает правило.')
  })

  it('localizes the dynamic fair-play reason', () => {
    const reason = '67% unsupported — needs fair-play confirmation from both players'
    expect(localizeReason('ru', reason)).toContain('67%')
    expect(localizeReason('be', reason)).toContain('67%')
    expect(localizeReason('en', reason)).toContain('67%')
  })

  it('never leaks an unknown English reason to the chat', () => {
    expect(localizeReason('ru', 'Some brand new engine reason')).toBe('Ход нарушает правило.')
  })
})
