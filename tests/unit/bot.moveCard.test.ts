import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { pickLabelIndex, renderCardImages } from '../../bot/art.ts'
import { ATLAS } from '../../bot/font-atlas.ts'
import { t } from '../../bot/i18n.ts'
import { cellKey } from '../../src/engine/rules.ts'
import { createSession, commitPlayerPlacement } from '../../bot/game.ts'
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

/** Bot API-клиент шлёт и JSON, и multipart; тесты должны видеть оба тела. */
function readBody(init?: RequestInit): Record<string, unknown> {
  const raw = init?.body
  if (!raw) return {}
  if (typeof raw === 'string') return JSON.parse(raw) as Record<string, unknown>
  if (raw instanceof FormData) {
    return Object.fromEntries(
      [...raw.entries()].map(([key, value]) => [
        key,
        value instanceof Blob ? `blob:${value.size}` : value,
      ]),
    )
  }
  return {}
}

describe('move card (image fallback for HTML widgets)', () => {
  it('keeps the legacy rich/text card renderer for older clients', () => {
    const session = createSession(401, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 19)!
    session.you.filled.add(cellKey(10, 0)) // A0 — слева внизу
    session.opp.filled.add(cellKey(10, 1))

    const card = moveCard(session)
    const html = card.rich_message.html

    expect(html.match(/<table bordered compact>/g)).toHaveLength(3) // ты, соперник, фигура
    expect(html).not.toContain('<pre')
    expect(html).toContain('<b>Ваш контейнер</b>')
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

    expect(card.fallback).toContain('Ваш контейнер')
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

  it('records placed pieces and keeps them through session persistence', async () => {
    const session = createSession(404, 'ru', figures, 'easy', true)
    const fig = figures.find((f) => f.id === 1)!
    const cells: [number, number][] = [[10, 1]] // на полу, вход A0 свободен
    session.phase = 'you_place'
    session.pendingForYou = fig
    commitPlayerPlacement(session, fig, cells, false)

    expect(session.you.pieces).toEqual([{ id: 1, cells }])

    const store = new MemorySessionStore()
    await store.save(session)
    const back = await store.load(404)
    expect(back?.you.pieces).toEqual([{ id: 1, cells }])

    // Карточка с номерами в контейнере рендерится без ошибок.
    const images = renderCardImages(back!, figures)
    expect(images.container.length).toBeGreaterThan(0)
  })

  it('renders three valid PNGs and hides used figures from the panel', async () => {
    const session = createSession(403, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 19)!
    const images = renderCardImages(session, figures)

    for (const bytes of [images.container, images.cargo, images.figures]) {
      expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      expect(view.getUint32(16)).toBeGreaterThan(0)
      expect(view.getUint32(20)).toBeGreaterThan(0)
    }
    const container = new DataView(
      images.container.buffer,
      images.container.byteOffset,
      images.container.byteLength,
    )
    expect(container.getUint32(16)).toBeGreaterThan(700) // два контейнера рядом

    // IDAT должен быть корректным zlib-потоком; это ловит зависание/порчу
    // CompressionStream, из-за которого в Deno карточки вообще не отправлялись.
    const idatLength = container.getUint32(33)
    expect(String.fromCharCode(...images.container.subarray(37, 41))).toBe('IDAT')
    const raw = inflateSync(images.container.subarray(41, 41 + idatLength))
    expect(raw.length).toBe((container.getUint32(16) * 4 + 1) * container.getUint32(20))

    session.you.available = new Map(figures.slice(0, 2).map((f) => [f.id, f]))
    const limited = renderCardImages(session, figures)
    const panel = new DataView(limited.figures.buffer, limited.figures.byteOffset, limited.figures.byteLength)
    expect(panel.getUint32(20)).toBe(30 + 64 + 10) // только один ряд доступных figure
  })

  it('sends three PNGs instead of a rich card and asks the question once', async () => {
    const store = new MemorySessionStore()
    const session = createSession(402, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 1)!
    session.you.filled.add(cellKey(10, 0))
    await store.save(session)

    const calls: { method: string; body: Record<string, unknown> }[] = []
    const original = globalThis.fetch
    let nextId = 100
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = String(input).split('/').pop() ?? ''
      const body = readBody(init)
      calls.push({ method, body })
      return new Response(JSON.stringify({ ok: true, result: { message_id: nextId++ } }), { status: 200 })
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

      expect(calls.some((c) => c.method === 'sendWidget')).toBe(false)
      expect(calls.some((c) => c.method === 'sendRichMessage')).toBe(false)
      const photos = calls.filter((c) => c.method === 'sendPhoto')
      expect(photos).toHaveLength(3)
      expect(photos.every((c) => String(c.body.photo ?? '').startsWith('blob:'))).toBe(true)

      const captions = photos.map((c) => String(c.body.caption ?? ''))
      expect(captions[0]).toContain('Счёт')
      expect(captions[1]).toContain('Куда разместите')
      expect(captions[1]).not.toContain('Куда разместим')
      expect(captions[1]).toContain('24B14A11')
      expect(captions[2]).toContain('Груз остался')
      expect(captions.filter((text) => text.includes('Куда разместите'))).toHaveLength(1)
      expect(
        calls.some(
          (c) => c.method === 'sendMessage' && String(c.body.text ?? '').includes('Куда разместите'),
        ),
      ).toBe(false)

      const saved = await store.load(402)
      expect(saved?.containerPhotoId).toBe(102)
      expect(saved?.cargoPhotoId).toBe(103)
      expect(saved?.figuresPhotoId).toBe(104)

      calls.length = 0
      await routeUpdate('t', resume, { figures, store, widgets: true })
      expect(calls.filter((c) => c.method === 'editMessageMedia')).toHaveLength(3)
      expect(calls.some((c) => c.method === 'sendPhoto')).toBe(false)
      expect(calls.some((c) => c.method === 'sendRichMessage')).toBe(false)
    } finally {
      globalThis.fetch = original
    }
  })

  it('writes «Загрузки:» before the cargo list under each container', () => {
    expect(t('ru', 'cardLoads')).toBe('Загрузки:')
    expect(t('be', 'cardLoads')).toBe('Загрузкі:')
    expect(t('en', 'cardLoads')).toBe('Loads:')

    /** Строка «Загрузки: …» лежит ниже подписей колонок (y ≈ 408). */
    const footPixels = (bytes: Uint8Array): number => {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      const width = view.getUint32(16)
      const height = view.getUint32(20)
      const idatLength = view.getUint32(33)
      const raw = inflateSync(bytes.subarray(41, 41 + idatLength))
      const stride = width * 4 + 1
      let bright = 0
      for (let y = 404; y < Math.min(height, 430); y++) {
        for (let x = 0; x < width; x++) {
          if (raw[y * stride + 1 + x * 4] > 100) bright++ // цвет текста #A7B7C6
        }
      }
      return bright
    }

    const empty = createSession(405, 'ru', figures, 'easy', true)
    const loaded = createSession(406, 'ru', figures, 'easy', true)
    const cells: [number, number][] = [[10, 1], [10, 2]]
    loaded.you.pieces.push({ id: 15, cells })
    for (const [r, c] of cells) loaded.you.filled.add(cellKey(r, c))

    expect(footPixels(renderCardImages(loaded, figures).container)).toBeGreaterThan(0)
    expect(footPixels(renderCardImages(empty, figures).container)).toBe(0)
  })

  it('puts the figure number on a cell free of dots and the A0 entry', () => {
    const line: [number, number][] = [[0, 0], [0, 1], [0, 2]]
    expect(pickLabelIndex(line)).toBe(1) // центр
    expect(pickLabelIndex(line, new Set([1]))).not.toBe(1) // точка 1/2 заняла центр
    // В контейнере вход A0 помечен рамкой и точкой — номер уходит на соседнюю клетку.
    const atEntry: [number, number][] = [[10, 0]]
    expect(pickLabelIndex(atEntry, new Set([0]))).toBe(0) // единственная клетка — без выбора
  })

  it('renders every localized widget label with design-system glyphs', () => {
    const head = ['cardYou', 'cardOpp']
    const body = ['cardIncoming', 'cardOrder', 'cardOrderHint', 'cardNoCargo', 'cardDots', 'cardAvailable', 'cardEmpty', 'cardLoads']
    for (const lang of ['ru', 'be', 'en'] as const) {
      for (const key of head) {
        for (const char of t(lang, key)) expect(ATLAS.head20.glyphs[char], `${lang}/${key}: ${char}`).toBeDefined()
      }
      for (const key of body) {
        const value = t(lang, key, { fig: 'F19' })
        expect(value.length).toBeGreaterThan(0)
        for (const char of value) expect(ATLAS.body14.glyphs[char], `${lang}/${key}: ${char}`).toBeDefined()
      }
    }
    // Заказ печатается JetBrains Mono — тире тоже должно быть в атласе.
    for (const char of '1–27') expect(ATLAS.mono34.glyphs[char]).toBeDefined()
    expect(t('ru', 'cardYou')).not.toBe(t('en', 'cardYou'))
  })

  it('marks sealed cells with a red X like the web container', () => {
    const dead = createSession(408, 'ru', figures, 'easy', true)
    // Стена в колонке 1 отгораживает колонки 2…14 от входа A0.
    for (let r = 0; r < dead.rows; r++) dead.you.filled.add(cellKey(r, 1))
    const bytes = renderCardImages(dead, figures).container
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const width = view.getUint32(16)
    const idatLength = view.getUint32(33)
    const raw = inflateSync(bytes.subarray(41, 41 + idatLength))
    const stride = width * 4 + 1
    const redPixels = (cx: number, cy: number): number => {
      let found = 0
      for (let y = cy - 9; y <= cy + 9; y++) {
        for (let x = cx - 9; x <= cx + 9; x++) {
          const at = y * stride + 1 + x * 4
          if (raw[at] > 150 && raw[at + 1] < 120 && raw[at + 2] < 150) found++
        }
      }
      return found
    }
    // Сетка: margin 16 + head 36, клетка 30. Колоночная стена — c=1, мёртвая — c=5.
    const gridY = 16 + 36
    expect(redPixels(16 + 5 * 30 + 15, gridY + 5 * 30 + 15)).toBeGreaterThan(0)
    expect(redPixels(16 + 0 * 30 + 15, gridY + 5 * 30 + 15)).toBe(0) // входная колонка живая
    expect(redPixels(16 + 1 * 30 + 15, gridY + 5 * 30 + 15)).toBe(0) // груз — не X
  })
})
