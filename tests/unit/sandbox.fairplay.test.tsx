// Fair-play protocol in the Sandbox (>50 % overhang): the first Place only asks for
// confirmation, the second one commits, and an approval never survives undo.
// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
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
  expect(await screen.findByText(T('MY FIGURES — ONE SET OF 27'))).toBeInTheDocument()
  return user
}

function cell(row: number, col: number): SVGElement {
  return boardSvg().children[(row * 15) + col] as SVGElement
}

async function placeMono(user: ReturnType<typeof userEvent.setup>, col: number) {
  await user.click(screen.getByTitle(/^F01 /))
  await user.click(cell(10, col))
  await user.click(screen.getByRole('button', { name: T('Place') }))
}

// F05 is a 5-cell bar; on top of a single Mono at A0 only its first cell is grounded,
// so B0→B4 is 80 % unsupported — squarely in the fair-play zone.
async function markBar80(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTitle(/^F05 /))
  await user.click(cell(9, 0))
  await user.click(cell(9, 4))
}

const fairPlayPrompt = (pct: string) => T(
  "{reason}. In a real match this needs the opponent's fair-play OK — click Place again to confirm you'd still place it here.",
  { reason: T('{pct}% unsupported — needs fair-play confirmation from both players', { pct }) },
)

describe('Sandbox fair play (>50 % overhang)', () => {
  it('asks for confirmation first and commits only on the second Place', async () => {
    const user = await openFreeSandbox()
    await placeMono(user, 0)
    expect(await screen.findByText(T('Move {seq}: {notation}', { seq: '1', notation: '01A0' }))).toBeInTheDocument()

    await markBar80(user)
    await user.click(screen.getByRole('button', { name: T('Place') }))

    expect(await screen.findByText(fairPlayPrompt('80'))).toBeInTheDocument()
    expect(screen.queryByText(T('Move {seq}: {notation}', { seq: '2', notation: '05B0B4' }))).toBeNull()

    await user.click(screen.getByRole('button', { name: T('Place') }))
    expect(await screen.findByText(T('Move {seq}: {notation}', { seq: '2', notation: '05B0B4' }))).toBeInTheDocument()
    expect(screen.getByTitle(/^F05 /)).toBeDisabled()

    // The canonical record must keep the verdict, not just the board: the confirmed
    // overhang is written as result.fairPlay = true (that is what appendMove re-checks).
    let written = ''
    ;(globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker = vi.fn(async () => ({
      name: 'fp.json',
      createWritable: async () => ({ write: async (data: string) => { written = data }, close: async () => undefined }),
    }))
    await user.click(screen.getByTestId('free-save'))
    await waitFor(() => expect(written).toContain('puzzlestow-match'))
    const saved = JSON.parse(written)
    expect(saved.moves[1].notation).toBe('05B0B4')
    expect(saved.moves[1].result.fairPlay).toBe(true)
    expect(saved.moves[1].result.overhangPermille).toBe(800)
  })

  it('does not reuse an approval after undo — the same cells ask again', async () => {
    const user = await openFreeSandbox()
    await placeMono(user, 0)
    await markBar80(user)
    await user.click(screen.getByRole('button', { name: T('Place') }))
    await user.click(screen.getByRole('button', { name: T('Place') }))
    expect(await screen.findByText(T('Move {seq}: {notation}', { seq: '2', notation: '05B0B4' }))).toBeInTheDocument()

    await user.click(screen.getByTestId('free-undo'))
    expect(screen.getByTitle(/^F05 /)).toBeEnabled()

    await markBar80(user)
    await user.click(screen.getByRole('button', { name: T('Place') }))
    // A fresh placement needs a fresh confirmation — the old approval must be gone.
    expect(await screen.findByText(fairPlayPrompt('80'))).toBeInTheDocument()
    expect(screen.getByTestId('free-history-select')).toHaveValue('1')
  })

  // Sergey's reported case (2026-12-04): F08 at 08B8A6 was accepted silently. The
  // figure lands on B6, B7, B8 and A6 — ONE support point (A6 on the floor), one cell
  // stacked on it (B6), and two hanging (B7, B8). Under the support-point canon that
  // is 2 hanging / (1 support + 2 hanging) = 67 %, not the old 2/4 = 50 %.
  it('F08 at 08B8A6 (one support, two hanging cells) asks for fair play at 67 %', async () => {
    const user = await openFreeSandbox()
    await user.click(screen.getByTitle(/^F08 /))
    await user.click(cell(9, 8)) // B8 — dot 1
    await user.click(cell(10, 6)) // A6 — dot 2
    await user.click(screen.getByRole('button', { name: T('Place') }))

    expect(await screen.findByText(fairPlayPrompt('67'))).toBeInTheDocument()
    expect(screen.queryByText(T('Move {seq}: {notation}', { seq: '1', notation: '08B8A6' }))).toBeNull()

    await user.click(screen.getByRole('button', { name: T('Place') }))
    expect(await screen.findByText(T('Move {seq}: {notation}', { seq: '1', notation: '08B8A6' }))).toBeInTheDocument()
  })
})
