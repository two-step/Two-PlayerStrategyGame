// Task #43 — Dev/Test keeps canonical matchlog records, one per container.
// Your container is recorded as `side: self`, the engine's as `side: opponent`;
// both qualification timing windows are closed by the next request.
// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import App from '../../src/App'
import { translate } from '../../src/lib/i18n'
import * as rules from '../../src/engine/rules'
import { FIGURES } from './helpers'

type Row = Record<string, unknown>

function builder(result: { data: Row[] | null; error: { message: string; code?: string } | null }): Record<string, unknown> {
  const b: Record<string, unknown> = {}
  const chain = (): unknown => b
  for (const m of ['select', 'eq', 'order', 'limit', 'like', 'single', 'upsert', 'insert', 'update', 'delete']) b[m] = vi.fn(chain)
  b.then = (onFulfilled: (r: { data: Row[] | null; error: unknown }) => unknown) => Promise.resolve(result).then(onFulfilled)
  return b
}

const auth = { session: { user: { id: 'u1', email: 'x@y.z' } } }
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

vi.mock('jspdf', () => ({
  jsPDF: class {
    internal = { pageSize: { getWidth: () => 595.28, getHeight: () => 841.89 } }
    splitTextToSize = (text: string): string[] => [text]
    setFont = () => {}; setFontSize = () => {}; setTextColor = () => {}
    setLineWidth = () => {}; setDrawColor = () => {}; setFillColor = () => {}; setLineDashPattern = () => {}
    text = () => {}; rect = () => {}; roundedRect = () => {}; line = () => {}; circle = () => {}
    addPage = () => {}; save = () => {}
  },
}))
vi.mock('jspdf-autotable', () => ({ default: () => {} }))

class FakeAudio {
  loop = false; volume = 1; src = ''; paused = true
  private attrs = new Map<string, string>()
  async play() { this.paused = false; return undefined }
  pause() { this.paused = true }
  getAttribute(n: string) { return this.attrs.get(n) ?? null }
  setAttribute(n: string, v: string) { this.attrs.set(n, v) }
  removeAttribute(n: string) { return this.attrs.delete(n) }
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
  window.localStorage.clear()
  window.localStorage.setItem('ps_geo_prompt', 'done')
  window.localStorage.setItem('ps_novice_badge:u1', '1')
  window.history.replaceState({}, '', '/')
  vi.spyOn(Math, 'random').mockReturnValue(0.1) // you enter first; the engine requests your first figure
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const T = (key: string) => translate('BY', key)

async function openDevtest(user: ReturnType<typeof userEvent.setup>) {
  render(<App />)
  await user.click(screen.getByTitle('Dev/test environment (TO_DO item 6)'))
  await screen.findByText(T('Flip the coin'), {}, { timeout: 10_000 })
}

async function placeFirstIncoming(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByText(T('Flip the coin')))
  const incoming = await screen.findByText(/^F\d\d — /, { selector: 'p' }, { timeout: 30_000 })
  const figId = parseInt(incoming.textContent!.slice(1, 3), 10)
  const fig = FIGURES.find((f) => f.id === figId)!
  // Overhang canon (Sergey, 2026-12-04 — support POINTS, not supported cells): an
  // X-pentomino stands on its single bottom tip, so F16 reads 2 hanging vs 1 support
  // = 67 % on a virgin floor and only exists as a fair-play-pending placement. Such a
  // move is made the way a human makes it: order fair play, then submit again.
  const clean = rules.enumeratePlacements(fig, new Set(), 11)
  const cells = (clean.length ? clean : rules.enumerateAllLegal(fig, new Set(), 11))[0]
  expect(cells).toBeDefined()
  const notation = rules.formatNotation(fig.id, fig.dots.map((i) => ({ r: cells[i][0], c: cells[i][1] })), 11)
  await user.type(screen.getByPlaceholderText(T('figure id + point(s)')), notation)
  await user.click(screen.getByText('SUBMIT'))
  if (!clean.length) {
    await user.click(await screen.findByText(T('Order fair play'), {}, { timeout: 10_000 }))
    await user.click(screen.getByText('SUBMIT'))
  }
  return figId
}

describe('DevTest — canonical matchlog (#43)', () => {
  it('records your move as self and the engine move as opponent, with qualification timing', async () => {
    const user = userEvent.setup()
    await openDevtest(user)
    const incomingId = await placeFirstIncoming(user)
    expect(screen.getByTestId('devtest-matchlog')).toBeInTheDocument()

    // Your outgoing request closes your placement window; the engine then places
    // and its own next request closes the opponent's window.
    let clicked = false
    for (const id of [1, 2, 3, 4, 5, 6].filter((candidate) => candidate !== incomingId)) {
      const button = screen.getAllByTitle(new RegExp(`^F0${id}\\b`)).find((el) => el.tagName === 'BUTTON') as HTMLButtonElement | undefined
      if (button && !button.disabled) { await user.click(button); clicked = true; break }
    }
    expect(clicked).toBe(true)
    await waitFor(() => expect(screen.getByTestId('devtest-matchlog')).toHaveTextContent(/1 · сапернік 1/), { timeout: 30_000 })

    await user.click(screen.getByText(T('show matchlog JSON')))
    const bundle = JSON.parse(screen.getByTestId('matchlog-json').textContent!)
    expect(bundle.format).toBe('puzzlestow-match-bundle')
    expect(bundle.supported).toBe(true)
    expect(bundle.boardRows).toBe(11)
    expect(bundle.self.moves).toHaveLength(1)
    expect(bundle.self.moves[0].side).toBe('self')
    expect(bundle.self.moves[0].timing.qualification).toBe(true)
    const ownTiming = bundle.self.moves[0].timing
    expect(ownTiming.responseMs).toBe(
      Date.parse(ownTiming.answeredAt) - Date.parse(ownTiming.requestedAt)
      + Date.parse(ownTiming.responseAnsweredAt) - Date.parse(ownTiming.responseRequestedAt),
    )
    expect(bundle.opponent.moves).toHaveLength(1)
    expect(bundle.opponent.moves[0].side).toBe('opponent')
    expect(bundle.opponent.moves[0].timing.qualification).toBe(true)
    expect(bundle.self.checksum).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(bundle.opponent.checksum).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(screen.getByTestId('devtest-matchlog')).toHaveTextContent('✓')
  }, 120_000)

  it('gives rated play no matchlog viewer — no hints leak into the rated workbench', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('tab', { name: T('Rated Play') }))
    await screen.findByText(T('You have no scheduled games.'), {}, { timeout: 15_000 })
    expect(screen.queryByTestId('devtest-matchlog')).toBeNull()
    expect(screen.queryByText(T('show matchlog JSON'))).toBeNull()
  }, 60_000)
})
