// Client helpers of the Telegram Mini App PvP screen (`src/lib/pvp.ts`):
// pure functions only — language mapping, code normalisation, share links,
// startapp parsing, placement preview (shared engine check) and error mapping.

import { describe, expect, it, vi } from 'vitest'

vi.mock('../../src/lib/supabaseClient', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}))

import {
  normalizePvpCode,
  previewPlacement,
  pvpErrorMessage,
  pvpShareLink,
  pvpShareUrl,
  readPvpLaunchParams,
  readStartParamFromInitData,
  resolvePvpLang,
  resultReasonKey,
  stagePromptKey,
} from '../../src/lib/pvp'
import { cellKey, getOrientations } from '../../src/engine/rules'
import { translate } from '../../src/lib/i18n'
import { FIGURE_FIXTURE } from '../../bot/figures.fixture.ts'
import { figuresFromFixture } from '../../bot/figureGeometry.ts'

const FIGURES = figuresFromFixture(FIGURE_FIXTURE)
const figById = (id: number) => FIGURES.find((f) => f.id === id)!

describe('pvp client helpers', () => {
  it('maps Telegram language_code to a site language', () => {
    expect(resolvePvpLang('ru')).toBe('RU')
    expect(resolvePvpLang('ru-RU')).toBe('RU')
    expect(resolvePvpLang('be')).toBe('BY')
    expect(resolvePvpLang('be-BY')).toBe('BY')
    expect(resolvePvpLang('en-US')).toBe('EN')
    expect(resolvePvpLang('de')).toBe('EN')
    expect(resolvePvpLang(undefined)).toBe('EN')
    expect(resolvePvpLang(null)).toBe('EN')
  })

  it('normalises game codes and rejects garbage', () => {
    expect(normalizePvpCode('  ab12cd ')).toBe('AB12CD')
    expect(normalizePvpCode('ABCD')).toBe('ABCD')
    expect(normalizePvpCode('A1B2C3D4E5F6')).toBe('A1B2C3D4E5F6')
    expect(normalizePvpCode('A1B2C3D4E5F6G')).toBeNull()
    expect(normalizePvpCode('AB')).toBeNull()
    expect(normalizePvpCode('AB-12')).toBeNull()
    expect(normalizePvpCode('')).toBeNull()
    expect(normalizePvpCode(null)).toBeNull()
    expect(normalizePvpCode(123456)).toBeNull()
  })

  it('builds the startapp deep link and the share URL', () => {
    expect(pvpShareLink('ABC234')).toBe('https://t.me/puzzlestow_bot?startapp=ABC234')
    const share = pvpShareUrl('ABC234', 'Join my PvP')
    expect(share.startsWith('https://t.me/share/url?')).toBe(true)
    const parsed = new URL(share)
    expect(parsed.searchParams.get('url')).toBe('https://t.me/puzzlestow_bot?startapp=ABC234')
    expect(parsed.searchParams.get('text')).toBe('Join my PvP')
  })

  it('reads start_param out of initData', () => {
    expect(readStartParamFromInitData('query_id=1&start_param=ABC234&hash=deadbeef')).toBe('ABC234')
    expect(readStartParamFromInitData('query_id=1&hash=deadbeef')).toBe('')
    expect(readStartParamFromInitData('')).toBe('')
  })

  it('reads the bot-provided language and invite code from the Mini App URL', () => {
    expect(readPvpLaunchParams('?lang=ru&startapp=ABC234')).toEqual({ code: 'ABC234', lang: 'RU' })
    expect(readPvpLaunchParams('?lang=by')).toEqual({ code: null, lang: 'BY' })
    expect(readPvpLaunchParams('?lang=be&code=24789H')).toEqual({ code: '24789H', lang: 'BY' })
    expect(readPvpLaunchParams('?start=abc234')).toEqual({ code: 'ABC234', lang: null })
    expect(readPvpLaunchParams('?lang=de&startapp=AB')).toEqual({ code: null, lang: null })
  })

  it('previews a single-dot placement on the local board', () => {
    const fig = figById(1)
    const filled = new Set<string>()

    const empty = previewPlacement(fig, [], filled, 11)
    expect(empty.cells).toBeNull()
    expect(empty.valid).toBe(false)
    expect(empty.ghostCells).toBeUndefined()

    // Row r=10 is row A (bottom), column 0 — the entrance corner A0.
    const ok = previewPlacement(fig, [{ r: 10, c: 0 }], filled, 11)
    expect(ok.valid).toBe(true)
    expect(ok.notation).toBe('01A0')
    expect(ok.reason).toBeNull()
    expect(ok.outOfBounds).toBe(false)
    expect(ok.ghostCells?.has(cellKey(10, 0))).toBe(true)

    // Outside the container: ghost hidden, flagged outOfBounds.
    const out = previewPlacement(fig, [{ r: 10, c: -1 }], filled, 11)
    expect(out.valid).toBe(false)
    expect(out.outOfBounds).toBe(true)
    expect(out.ghostCells).toBeUndefined()
    expect(out.reason).not.toBeNull()

    // Occupied cell: invalid, ghost still drawn, reason explained.
    const busy = previewPlacement(fig, [{ r: 10, c: 0 }], new Set([cellKey(10, 0)]), 11)
    expect(busy.valid).toBe(false)
    expect(busy.outOfBounds).toBe(false)
    expect(busy.ghostCells?.has(cellKey(10, 0))).toBe(true)
    expect(busy.reason).not.toBeNull()
  })

  it('previews a two-dot placement from the clicked reference dots', () => {
    // Figure 17 is the V pentomino (two reference dots).
    const fig = figById(17)
    expect(fig.dots.length).toBe(2)
    const ori = getOrientations(fig.cells)[0]
    const p0 = ori[fig.dots[0]]
    const p1 = ori[fig.dots[1]]
    const preview = previewPlacement(fig, [{ r: p0[0], c: p0[1] }, { r: p1[0], c: p1[1] }], new Set<string>(), 11)
    expect(preview.cells).not.toBeNull()
    expect(preview.notation.startsWith('17')).toBe(true)
    expect(preview.ghostCells?.size).toBe(5)
    // Clicking the same cell twice cannot match the dot offset.
    const bad = previewPlacement(fig, [{ r: 10, c: 0 }, { r: 10, c: 0 }], new Set<string>(), 11)
    expect(bad.cells).toBeNull()
    expect(bad.reason).toMatch(/reference dots/)
  })

  it('maps server errors to localized text', () => {
    expect(pvpErrorMessage('EN', new Error('Turn already changed — refresh the board')))
      .toBe(translate('EN', 'Turn already changed — the board has been refreshed.'))
    expect(pvpErrorMessage('RU', new Error('Not your turn')))
      .toBe(translate('RU', 'Not your turn.'))
    expect(pvpErrorMessage('EN', new Error('Some unexpected failure'))).toBe('Some unexpected failure')
    expect(pvpErrorMessage('EN', new Error('Failed to fetch')))
      .toBe(translate('EN', 'Connection error. Try again.'))
    expect(pvpErrorMessage('EN', new Error(''))).toBe(translate('EN', 'Connection error. Try again.'))
  })

  it('maps result reasons and stage prompts to i18n keys', () => {
    expect(resultReasonKey('five_lines')).toBe('Five lines closed.')
    expect(resultReasonKey('sealed_exit')).toBe('The exit was sealed (44d).')
    expect(resultReasonKey('pass')).toBe('Pass — no legal placement.')
    expect(resultReasonKey('cargo')).toBe('Cargo exhausted — result by score.')
    expect(resultReasonKey('draw')).toBe('Cargo exhausted — result by score.')
    expect(resultReasonKey(null)).toBe('')
    expect(stagePromptKey('waiting')).toBe('Waiting for the game to start…')
    expect(stagePromptKey('order')).toBe('Your turn: request a figure for the opponent.')
    expect(stagePromptKey('place')).toBe('Your turn: place {fig} in your container.')
    expect(stagePromptKey('fair_play')).toBe('Fair play: opponent asks to approve {fig} ({pct}% overhang).')
    expect(stagePromptKey('finished')).toBe('')
  })
})
