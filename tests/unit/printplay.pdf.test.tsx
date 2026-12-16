// Print&Play PDF export tests (TO_DO 45): the three download buttons drive the real
// jsPDF drawing code against a recording mock of the jsPDF class, asserting the save
// filename and that the drawing actually happened (page setup, cells, figures, footer).
// @vitest-environment jsdom
import { afterEach, afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import App from '../../src/App'
import { translate } from '../../src/lib/i18n'

type Row = Record<string, unknown>

function builder(result: { data: Row[] | null; error: { message: string; code?: string } | null }): Record<string, unknown> {
  const b: Record<string, unknown> = {}
  const chain = (): unknown => b
  for (const m of ['select', 'eq', 'order', 'limit', 'like', 'single', 'upsert', 'insert', 'update', 'delete']) {
    b[m] = vi.fn(chain)
  }
  b.then = (onFulfilled: (r: { data: Row[] | null; error: unknown }) => unknown) =>
    Promise.resolve(result).then(onFulfilled)
  return b
}

const auth = { session: null as null | { user: { id: string; email: string } } }

vi.mock('../../src/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: auth.session } }),
      onAuthStateChange: (cb?: (e: string, s: unknown) => void) => {
        if (cb) queueMicrotask(() => cb('INITIAL_SESSION', auth.session))
        return { data: { subscription: { unsubscribe() {} } } }
      },
      signOut: async () => ({ error: null }),
    },
    from: (table: string) => {
      if (table === 'users') return builder({ data: null, error: { code: 'PGRST116', message: 'no rows' } })
      return builder({ data: [], error: null })
    },
  },
}))

// Recording jsPDF: every call lands in `log` as [method, ...args]; the geometry helpers
// need internal.pageSize (A4 pt: 595×842) and splitTextToSize.
type Call = [string, ...unknown[]]
const pdfLog: Call[] = []
vi.mock('jspdf', () => ({
  jsPDF: class {
    constructor(_opts?: unknown) { pdfLog.push(['__construct', _opts]) }
    internal = { pageSize: { getWidth: () => 595.28, getHeight: () => 841.89 } }
    splitTextToSize = (text: string): string[] => [text]
    setFont = (...a: unknown[]) => pdfLog.push(['setFont', ...a])
    setFontSize = (...a: unknown[]) => pdfLog.push(['setFontSize', ...a])
    setTextColor = (...a: unknown[]) => pdfLog.push(['setTextColor', ...a])
    setLineWidth = (...a: unknown[]) => pdfLog.push(['setLineWidth', ...a])
    setDrawColor = (...a: unknown[]) => pdfLog.push(['setDrawColor', ...a])
    setFillColor = (...a: unknown[]) => pdfLog.push(['setFillColor', ...a])
    setLineDashPattern = (...a: unknown[]) => pdfLog.push(['setLineDashPattern', ...a])
    addFileToVFS = (...a: unknown[]) => pdfLog.push(['addFileToVFS', ...a])
    addFont = (...a: unknown[]) => pdfLog.push(['addFont', ...a])
    text = (...a: unknown[]) => pdfLog.push(['text', ...a])
    rect = (...a: unknown[]) => pdfLog.push(['rect', ...a])
    roundedRect = (...a: unknown[]) => pdfLog.push(['roundedRect', ...a])
    line = (...a: unknown[]) => pdfLog.push(['line', ...a])
    circle = (...a: unknown[]) => pdfLog.push(['circle', ...a])
    addPage = () => pdfLog.push(['addPage'])
    save = (name: string) => pdfLog.push(['save', name])
  },
}))
vi.mock('jspdf-autotable', () => ({ default: () => {} }))

class FakeAudio {
  loop = false
  volume = 1
  src = ''
  paused = true
  private attrs = new Map<string, string>()
  async play() { this.paused = false; return undefined }
  pause() { this.paused = true }
  getAttribute(n: string) { return this.attrs.get(n) ?? null }
  setAttribute(n: string, v: string) { this.attrs.set(n, v) }
  removeAttribute(n: string) { this.attrs.delete(n) }
}

let originalFetch: typeof fetch
beforeAll(() => {
  originalFetch = globalThis.fetch
  globalThis.fetch = (async () => { throw new TypeError('offline') }) as typeof fetch
  vi.stubGlobal('Audio', FakeAudio as unknown as typeof Audio)
})
afterAll(() => {
  globalThis.fetch = originalFetch
  vi.unstubAllGlobals()
})
beforeEach(() => {
  auth.session = null
  window.localStorage.clear()
  window.localStorage.setItem('ps_geo_prompt', 'done')
  window.history.replaceState({}, '', '/')
  pdfLog.length = 0
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const T = (key: string) => translate('BY', key)

async function openPrintPlay(user: ReturnType<typeof userEvent.setup>) {
  render(<App />)
  await user.click((await screen.findAllByText(T('Print & Play'))).find((el) => el.tagName === 'BUTTON')!)
  await screen.findByText(T('Container Templates'), {}, { timeout: 10_000 })
}

const textCalls = (): Call[] => pdfLog.filter((c) => c[0] === 'text')
const texts = (): string[] => textCalls().map((c) => String(c[1]))
const near = (actual: unknown, expected: number): boolean =>
  typeof actual === 'number' && Math.abs(actual - expected) < 0.01
const hasTextNear = (value: string, x: number, y: number): boolean =>
  textCalls().some((c) => c[1] === value && near(c[2], x) && near(c[3], y))

describe('Print & Play — PDF exports', () => {
  it('container templates: app canon with A0, bottom columns and right-only row labels', async () => {
    const user = userEvent.setup()
    await openPrintPlay(user)
    const cell = 45.354
    const x0 = (841.89 - 15 * cell) / 2
    const y0 = 62
    const top11 = 44
    const width = 15 * cell
    const btn10 = screen.getByText((_, el) => el?.textContent === `Спампаваць PDF — ${T('15×10 Standard')}` && el.tagName === 'BUTTON')!
    fireEvent.click(btn10)
    expect(pdfLog.filter((c) => c[0] === 'save')).toEqual([['save', 'PuzzleStow_Container_15x10_Standard.pdf']])
    // 16 verticals + 11 horizontals; A0 is a filled cyan cell, not a circle.
    expect(pdfLog.filter((c) => c[0] === 'line').length).toBeGreaterThanOrEqual(27)
    expect(texts()).toContain('A0')
    expect(texts().filter((s) => s === 'A')).toHaveLength(1)
    expect(hasTextNear('A', x0 + width + 9, y0 + 9 * cell + cell / 2 + 3)).toBe(true)
    expect(hasTextNear('0', x0 + cell / 2, y0 + 10 * cell + 9)).toBe(true)
    expect(hasTextNear('14', x0 + 14 * cell + cell / 2, y0 + 10 * cell + 9)).toBe(true)
    expect(textCalls().some((c) => c[1] === '0' && Number(c[3]) < y0)).toBe(false)
    expect(textCalls().some((c) => c[1] === 'A' && Number(c[2]) < x0)).toBe(false)
    // Embedded Unicode fonts replace the old Helvetica that produced mojibake.
    expect(pdfLog.filter((c) => c[0] === 'addFileToVFS').length).toBe(4)
    expect(pdfLog.filter((c) => c[0] === 'addFont').length).toBe(4)
    expect(pdfLog.some((c) => c[0] === 'setFont' && c[1] === 'Inter')).toBe(true)

    pdfLog.length = 0
    const btn11 = screen.getByText((_, el) => el?.textContent === `Спампаваць PDF — ${T('15×11 Beginner')}` && el.tagName === 'BUTTON')!
    fireEvent.click(btn11)
    expect(pdfLog.filter((c) => c[0] === 'save')).toEqual([['save', 'PuzzleStow_Container_15x11_Beginner.pdf']])
    // Canon: the J/K separator (dashed cyan) is only on the beginner sheet.
    expect(pdfLog.some((c) => c[0] === 'setLineDashPattern' && JSON.stringify(c[1]) === '[4,3]')).toBe(true)
    expect(hasTextNear('K', x0 + width + 9, top11 + cell / 2 + 3)).toBe(true)
    expect(hasTextNear('14', x0 + 14 * cell + cell / 2, top11 + 11 * cell + 9)).toBe(true)
    // The 11-row labels stay above the footer line at pageH - 32.
    expect(top11 + 11 * cell + 9).toBeLessThan(595.28 - 32 - 6)
  }, 60_000)

  it('cut-out figures: two full sets, numbers and dots, no garbled text', async () => {
    const user = userEvent.setup()
    await openPrintPlay(user)
    fireEvent.click(screen.getByText(T('Download Cut-Out Figures (print, cut, play)')).closest('button')!)
    expect(pdfLog.filter((c) => c[0] === 'save')).toEqual([['save', 'PuzzleStow_CutOut_Figures.pdf']])
    // 27 figures × 2 sets → at least 54 dashed card outlines; dots are filled circles.
    expect(pdfLog.filter((c) => c[0] === 'roundedRect').length).toBeGreaterThanOrEqual(54)
    expect(pdfLog.filter((c) => c[0] === 'circle').length).toBeGreaterThanOrEqual(54)
    expect(texts().some((s) => s.includes('камплект A'))).toBe(true)
    expect(texts().some((s) => s.includes('камплект B'))).toBe(true)
    expect(texts().join(' ')).not.toMatch(/0;8G85|D83C@0E/)
  }, 60_000)

  it('complete pack: cover, rules, cards, both fields, drawn and cut figures', async () => {
    const user = userEvent.setup()
    await openPrintPlay(user)
    fireEvent.click(screen.getByText(T('Download Complete Pack (Rules + Both Templates + Figures)')).closest('button')!)
    expect(pdfLog.filter((c) => c[0] === 'save')).toEqual([['save', 'PuzzleStow_PrintPlay_Complete_Pack.pdf']])
    expect(pdfLog.filter((c) => c[0] === 'addPage').length).toBeGreaterThanOrEqual(8)
    expect(texts()).toContain('© PuzzleStow · puzzlestow.com')
    expect(texts().some((s) => s.includes('Зачыненне'))).toBe(true)
    expect(texts().join(' ')).not.toMatch(/0;8G85|D83C@0E/)
  }, 60_000)
})
