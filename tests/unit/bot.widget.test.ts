import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { cellKey } from '../../src/engine/rules.ts'
import { createSession } from '../../bot/game.ts'
import { loadFigures } from '../../bot/figures.ts'
import {
  decodeWidgetRequest,
  decodeWidgetState,
  encodeWidgetRequest,
  encodeWidgetState,
  stateFromSession,
  utf8Bytes,
  widgetCaption,
  widgetHtml,
  widgetLimits,
} from '../../bot/widget.ts'

const figures = loadFigures()

describe('widget state codec (phase B1)', () => {
  it('round-trips session state within 1024 B', () => {
    const session = createSession(1, 'ru', figures, 'easy', true)
    session.you.filled.add(cellKey(10, 0)) // A0 — вход, строка A внизу
    session.pendingForYou = figures[6]
    session.you.score = 1
    session.opp.score = 2

    const state = stateFromSession(session)
    const encoded = encodeWidgetState(state)

    expect(utf8Bytes(encoded)).toBeLessThanOrEqual(1024)
    expect(state.you[10 * 15 + 0]).toBe('1')
    expect(state.figureId).toBe(figures[6].id)
    expect(decodeWidgetState(encoded)).toEqual(state)
  })

  it('rejects malformed state instead of reviving garbage', () => {
    const good = encodeWidgetState(stateFromSession(createSession(2, 'en', figures, 'easy', true)))
    const broken = JSON.parse(good) as Record<string, unknown>
    broken.p = '10101'
    expect(decodeWidgetState(JSON.stringify(broken))).toBeNull()
    expect(decodeWidgetState('not json')).toBeNull()
    expect(decodeWidgetState(null)).toBeNull()
    expect(decodeWidgetState(JSON.stringify({ ...broken, v: 99, p: '0'.repeat(165) }))).toBeNull()
  })

  it('truncates long errors so chat_data never exceeds the limit', () => {
    const session = createSession(3, 'ru', figures, 'easy', true)
    const state = stateFromSession(session, 'x'.repeat(500))
    expect(utf8Bytes(encodeWidgetState(state))).toBeLessThanOrEqual(1024)
    expect(decodeWidgetState(encodeWidgetState(state))?.error).toHaveLength(120)
  })
})

describe('widget requests (phase B1)', () => {
  it('encodes and decodes every request type', () => {
    expect(decodeWidgetRequest(encodeWidgetRequest({ kind: 'place', r: 10, c: 0, q: 3 }))).toEqual({
      kind: 'place',
      r: 10,
      c: 0,
      q: 3,
    })
    expect(decodeWidgetRequest(encodeWidgetRequest({ kind: 'rotate', q: 1 }))).toEqual({
      kind: 'rotate',
      q: 1,
    })
    expect(decodeWidgetRequest('u')).toEqual({ kind: 'undo' })
    expect(decodeWidgetRequest('x')).toEqual({ kind: 'pass' })
    expect(decodeWidgetRequest('f')).toEqual({ kind: 'refresh' })
    expect(decodeWidgetRequest('y')).toEqual({ kind: 'fair', approve: true })
    expect(decodeWidgetRequest('n')).toEqual({ kind: 'fair', approve: false })
    expect(encodeWidgetRequest({ kind: 'fair', approve: false })).toBe('n')
  })

  it('rejects out-of-board taps, bad rotations and oversized payloads', () => {
    expect(decodeWidgetRequest('p:11:0:0')).toBeNull()
    expect(decodeWidgetRequest('p:0:15:0')).toBeNull()
    expect(decodeWidgetRequest('p:0:0:4')).toBeNull()
    expect(decodeWidgetRequest('r:-1')).toBeNull()
    expect(decodeWidgetRequest('p:0:0:0' + 'x'.repeat(70))).toBeNull()
  })
})

describe('widget HTML and fallback (phase B1)', () => {
  it('fits 32 KB raw and 4 KB compressed, with no network APIs', () => {
    const html = widgetHtml(figures)
    const state = encodeWidgetState(stateFromSession(createSession(4, 'be', figures, 'easy', true)))
    const limits = widgetLimits(html, state)

    expect(limits.htmlBytes).toBeLessThanOrEqual(32_768)
    expect(deflateSync(html, { level: 9 }).length).toBeLessThanOrEqual(4096)
    expect(html).toContain('window.TelegramWidget')
    expect(html).toContain('W.request(')
    expect(html).toContain('chatDataChanged')
    expect(html).toContain('var(--tg-theme-text-color)')
    expect(html).not.toContain('fetch(')
    expect(html).not.toContain('XMLHttpRequest')
  })

  it('caption fallback carries full board and cargo for clients without widgets', () => {
    const session = createSession(5, 'ru', figures, 'easy', true)
    session.pendingForYou = figures[0]
    const caption = widgetCaption(session)

    expect(caption).toContain('Счёт')
    expect(caption).toContain('K  ')
    expect(caption).toContain('A  ')
    expect(caption).toContain('вход ▸ A0')
    expect(caption).toContain('Твой груз')
  })
})
