// Task #38 — replayable free Sandbox session: single-use figures, undo/history,
// reset and save/load through the canonical matchlog record.
// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import App from '../../src/App'
import { translate } from '../../src/lib/i18n'

type Row = Record<string, unknown>

function builder(result: { data: Row[] | null; error: { message: string; code?: string } | null }): Record<string, unknown> {
  const b: Record<string, unknown> = {}
  const chain = (): unknown => b
  for (const m of ['select', 'eq', 'order', 'limit', 'like', 'single', 'upsert', 'insert', 'update', 'delete']) b[m] = vi.fn(chain)
  b.then = (onFulfilled: (r: { data: Row[] | null; error: unknown }) => unknown) => Promise.resolve(result).then(onFulfilled)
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
    from: (table: string) => table === 'users'
      ? builder({ data: null, error: { code: 'PGRST116', message: 'no rows' } })
      : builder({ data: [], error: null }),
  },
}))

class FakeAudio {
  loop = false
  volume = 1
  src = ''
  paused = true
  async play() { this.paused = false; return undefined }
  pause() { this.paused = true }
  getAttribute() { return null }
  setAttribute() {}
  removeAttribute() {}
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
  auth.session = { user: { id: 'u1', email: 'x@y.z' } }
  window.localStorage.clear()
  window.localStorage.setItem('ps_geo_prompt', 'done')
  window.localStorage.setItem('ps_novice_badge:u1', '1')
  window.history.replaceState({}, '', '/')
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const T = (key: string, params?: Record<string, string>) => translate('BY', key, params)

function boardSvg(): SVGSVGElement {
  const crosshair = [...document.querySelectorAll('svg')].find(el => el.getAttribute('style')?.includes('crosshair'))
  if (crosshair) return crosshair as unknown as SVGSVGElement
  const wide = [...document.querySelectorAll('svg')].find(el => el.children.length >= 150)
  if (!wide) throw new Error('container SVG not found')
  return wide as unknown as SVGSVGElement
}

async function openFreeSandbox() {
  const user = userEvent.setup()
  render(<App />)
  for (let i = 0; i < 20; i++) {
    await new Promise(r => setTimeout(r, 250))
    if (screen.queryByTitle(T('Sign out')) !== null) break
  }
  expect(screen.queryByTitle(T('Sign out'))).not.toBeNull()
  await user.click((await screen.findAllByText(T('Sandbox'))).find(el => el.tagName === 'BUTTON')!)
  expect(await screen.findByText(T('ALL 27 FIGURES — FREE PLACEMENT'))).toBeInTheDocument()
  return user
}

async function placeMono(user: ReturnType<typeof userEvent.setup>, col: number) {
  await user.click(screen.getByTitle(/^F01 /))
  const cell = boardSvg().children[(10 * 15) + col] as SVGElement
  await user.click(cell)
  await user.click(screen.getByRole('button', { name: T('Place') }))
}

describe('Sandbox free session (#38)', () => {
  it('uses each figure once and records a navigable history', async () => {
    const user = await openFreeSandbox()
    expect(screen.getByTestId('free-undo')).toBeDisabled()
    expect(screen.getByText(T('No moves yet — pick a figure and place it.'))).toBeInTheDocument()

    await placeMono(user, 2)
    expect(await screen.findByText(T('Move {seq}: {notation}', { seq: '1', notation: '01A2' }))).toBeInTheDocument()
    expect(screen.getByTitle(/^F01 /)).toBeDisabled()
    expect(screen.getByTestId('free-undo')).toBeEnabled()

    await user.click(screen.getByTestId('free-undo'))
    expect(screen.getByTitle(/^F01 /)).toBeEnabled()
    expect(screen.getByText(T('No moves yet — pick a figure and place it.'))).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: T('Redo') }))
    expect(screen.getByTitle(/^F01 /)).toBeDisabled()
    expect(screen.getByTestId('free-history-select')).toHaveValue('1')
  })

  it('saves, resets and reloads the container state', async () => {
    const user = await openFreeSandbox()
    await placeMono(user, 4)
    expect(await screen.findByText(T('Move {seq}: {notation}', { seq: '1', notation: '01A4' }))).toBeInTheDocument()

    await user.click(screen.getByTestId('free-save'))
    const saved = window.localStorage.getItem('ps_sandbox_free:u1')
    expect(saved).not.toBeNull()
    expect(saved).toContain('"format": "puzzlestow-match"')

    await user.click(screen.getByTestId('free-reset'))
    expect(screen.getByTitle(/^F01 /)).toBeEnabled()
    expect(screen.getByText(T('No moves yet — pick a figure and place it.'))).toBeInTheDocument()

    await user.click(screen.getByTestId('free-load'))
    expect(await screen.findByText(T('Move {seq}: {notation}', { seq: '1', notation: '01A4' }))).toBeInTheDocument()
    expect(screen.getByTitle(/^F01 /)).toBeDisabled()
  })
})
