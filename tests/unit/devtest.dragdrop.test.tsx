// Dev/Test Drag&Drop flow (TO_DO 64): opt-in switch off by default, drag the incoming
// figure onto your container using its dot1 anchor, drop fills the canonical
// click/notation selection, SUBMIT places it through the normal rules pipeline.
// @vitest-environment jsdom
import { afterEach, afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import App from '../../src/App'
import { translate } from '../../src/lib/i18n'
import * as rules from '../../src/engine/rules'
import { placementFromDragAnchor } from '../../src/lib/dragPlacement'
import { FIGURES } from './helpers'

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

const auth = { session: { user: { id: 'u1', email: 'x@y.z' } } }
vi.mock('../../src/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: auth.session } }),
      onAuthStateChange: (_e: string, cb?: (e: string, s: unknown) => void) => {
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
  window.localStorage.clear()
  window.localStorage.setItem('ps_geo_prompt', 'done')
  window.history.replaceState({}, '', '/')
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const T = (key: string) => translate('BY', key)

function dispatchPointer(target: EventTarget, type: string, clientX: number, clientY: number) {
  act(() => {
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY }))
  })
}

describe('DevTest — Drag&Drop (TO_DO 64)', () => {
  it('is off by default, and when enabled drags the incoming figure to a legal cell and submits it', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByTitle('Dev/test environment (TO_DO item 6)'))
    await screen.findByText(T('Flip the coin'), {}, { timeout: 10_000 })

    const toggle = screen.getByTestId('devtest-dragdrop-toggle')
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(toggle).toHaveTextContent(T('OFF'))

    await user.click(await screen.findByText(T('Flip the coin')))
    const incoming = await screen.findByText(/^F\d\d — /, { selector: 'p' }, { timeout: 30_000 })
    const figId = parseInt(incoming.textContent!.slice(1, 3), 10)
    const fig = FIGURES.find((f) => f.id === figId)!

    // Cell size 24 on Dev/Test (not compact), 11 rows; mock the board SVG rect.
    const boardWrap = screen.getByTestId('devtest-your-board')
    const svg = boardWrap.querySelector('svg')!
    vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: 15 * 24 + 26, height: 11 * 24 + 20,
      right: 15 * 24 + 26, bottom: 11 * 24 + 20, x: 0, y: 0, toJSON: () => ({}),
    } as DOMRect)

    // Find a cell where the original orientation is legal on the empty board.
    let target: { r: number; c: number } | null = null
    for (let r = 10; r >= 0 && !target; r--) {
      for (let c = 0; c < 15 && !target; c++) {
        const placement = placementFromDragAnchor(fig, 0, { r, c })
        if (rules.checkPlacement(placement.cells, new Set(), 11).ok) target = { r, c }
      }
    }
    expect(target).not.toBeNull()
    const px = target!.c * 24 + 12
    const py = target!.r * 24 + 12
    const source = screen.getByTestId('devtest-drag-source')

    // Off by default: pointer drag must be ignored.
    dispatchPointer(source, 'pointerdown', px, py)
    dispatchPointer(window, 'pointermove', px, py)
    dispatchPointer(window, 'pointerup', px, py)
    expect(screen.getByPlaceholderText(T('figure id + point(s)'))).toHaveValue('')

    // Enable the optional mode, drag and drop.
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    dispatchPointer(source, 'pointerdown', px, py)
    dispatchPointer(window, 'pointermove', px, py)
    expect(screen.getByTestId('devtest-drag-ghost')).toBeInTheDocument()
    dispatchPointer(window, 'pointerup', px, py)
    expect(screen.queryByTestId('devtest-drag-ghost')).toBeNull()

    // The drop filled the same click/notation selection the canonical flow produces.
    const expectedPoints = placementFromDragAnchor(fig, 0, target!).points
    const expectedNotation = rules.formatNotation(fig.id, expectedPoints, 11)
    await waitFor(() => expect(screen.getByPlaceholderText(T('figure id + point(s)'))).toHaveValue(expectedNotation))

    await user.click(screen.getByText('SUBMIT'))
    await waitFor(
      () => expect(screen.getByDisplayValue(T('Placed. Choose a figure to request for the opponent.'))).toBeInTheDocument(),
      { timeout: 10_000 },
    )
  }, 60_000)
})
