// Task #38 — replayable free Sandbox session: single-use figures, undo/history,
// reset and save/load through the canonical matchlog record.
// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import App from '../../src/App'
import { translate } from '../../src/lib/i18n'
import { appendMove, createMatch } from '../../src/lib/matchlog'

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
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  delete (globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker
  delete (globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker
})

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
    expect(screen.getByTestId('free-set-counter')).toHaveTextContent(T('{n} of 27 left', { n: '27' }))

    await placeMono(user, 2)
    expect(await screen.findByText(T('Move {seq}: {notation}', { seq: '1', notation: '01A2' }))).toBeInTheDocument()
    expect(screen.getByTitle(/^F01 /)).toBeDisabled()
    expect(screen.getByTestId('free-set-counter')).toHaveTextContent(T('{n} of 27 left', { n: '26' }))
    expect(screen.getByTestId('free-undo')).toBeEnabled()
    // One set, as in the game: the placed figure is gone from the bank, so a second
    // copy cannot be selected or placed at all.
    expect(screen.queryAllByTitle(/^F01 /)).toHaveLength(1)
    expect(screen.queryByText(T('Figure {id} already used in this session.', { id: '01' }))).toBeNull()

    await user.click(screen.getByTestId('free-undo'))
    expect(screen.getByTitle(/^F01 /)).toBeEnabled()
    expect(screen.getByTestId('free-set-counter')).toHaveTextContent(T('{n} of 27 left', { n: '27' }))
    expect(screen.getByText(T('No moves yet — pick a figure and place it.'))).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: T('Redo') }))
    expect(screen.getByTitle(/^F01 /)).toBeDisabled()
    expect(screen.getByTestId('free-history-select')).toHaveValue('1')

    // Hovering a move in the history highlights that figure in the container.
    expect(document.querySelectorAll('[data-testid="piece-highlight"]')).toHaveLength(0)
    await user.hover(screen.getByTestId('free-history-move-1'))
    expect(document.querySelectorAll('[data-testid="piece-highlight"]').length).toBeGreaterThan(0)
    await user.unhover(screen.getByTestId('free-history-move-1'))
    expect(document.querySelectorAll('[data-testid="piece-highlight"]')).toHaveLength(0)
  })

  it('saves the session to a file (Save As) and loads it back from disk', async () => {
    const user = await openFreeSandbox()
    await placeMono(user, 4)
    expect(await screen.findByText(T('Move {seq}: {notation}', { seq: '1', notation: '01A4' }))).toBeInTheDocument()

    // Save As: the picker receives the canonical suggested name, the written bytes
    // are the developed `puzzlestow-match` format.
    let written = ''
    const savePicker = vi.fn(async () => ({
      name: 'my-match.json',
      createWritable: async () => ({
        write: async (data: string) => { written = data },
        close: async () => undefined,
      }),
    }))
    ;(globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker = savePicker

    await user.click(screen.getByTestId('free-save'))
    await waitFor(() => expect(savePicker).toHaveBeenCalledTimes(1))
    const suggested = (savePicker.mock.calls[0] as unknown as [{ suggestedName: string }])[0].suggestedName
    expect(suggested).toMatch(/^puzzlestow-match-\d{8}-\d{4}-[a-z0-9]+\.json$/)
    expect(written).toContain('"format": "puzzlestow-match"')
    expect(await screen.findByTestId('free-file-notice')).toHaveTextContent(T('Session saved to {file}.', { file: 'my-match.json' }))

    await user.click(screen.getByTestId('free-reset'))
    expect(screen.getByTitle(/^F01 /)).toBeEnabled()
    expect(screen.getByText(T('No moves yet — pick a figure and place it.'))).toBeInTheDocument()

    // Load: the same bytes come back from a file on disk, fully verified.
    const loadPicker = vi.fn(async () => [{
      name: 'my-match.json',
      getFile: async () => ({ name: 'my-match.json', text: async () => written }) as unknown as File,
    }])
    ;(globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker = loadPicker

    await user.click(screen.getByTestId('free-load'))
    expect(await screen.findByText(T('Move {seq}: {notation}', { seq: '1', notation: '01A4' }))).toBeInTheDocument()
    expect(screen.getByTitle(/^F01 /)).toBeDisabled()
    expect(screen.getByTestId('free-set-counter')).toHaveTextContent(T('{n} of 27 left', { n: '26' }))
  })

  it('rejects a file that is not a valid puzzlestow-match record', async () => {
    const user = await openFreeSandbox()
    const loadPicker = vi.fn(async () => [{
      name: 'notes.json',
      getFile: async () => ({ name: 'notes.json', text: async () => '{"hello":"world"}' }) as unknown as File,
    }])
    ;(globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker = loadPicker

    await user.click(screen.getByTestId('free-load'))
    expect(await screen.findByText(T('That file is not a valid puzzlestow-match record.'))).toBeInTheDocument()
    expect(screen.getByText(T('No moves yet — pick a figure and place it.'))).toBeInTheDocument()
  })

  it('loads the self half of a saved Practice/Dev session bundle — own moves only', async () => {
    const user = await openFreeSandbox()
    const timing = {
      requestedAt: '2026-12-04T10:00:00.000Z',
      answeredAt: '2026-12-04T10:00:01.000Z',
      responseMs: 1000,
      qualification: false,
    }
    const self = appendMove(createMatch({ mode: 'practice' }), { side: 'self', fig: 1, dots: [[10, 0]], timing })
    const opponent = appendMove(createMatch({ mode: 'practice' }), { side: 'opponent', fig: 1, dots: [[10, 0]], timing })
    const bundle = { format: 'puzzlestow-match-bundle', version: 1, supported: true, boardRows: 11, self, opponent }
    ;(globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker = vi.fn(async () => [{
      name: 'practice-session.json',
      getFile: async () => ({ name: 'practice-session.json', text: async () => JSON.stringify(bundle) }) as unknown as File,
    }])

    await user.click(screen.getByTestId('free-load'))
    expect(await screen.findByText(T('Move {seq}: {notation}', { seq: '1', notation: self.moves[0].notation }))).toBeInTheDocument()
    expect(screen.getByTestId('free-set-counter')).toHaveTextContent(T('{n} of 27 left', { n: '26' }))
    expect(screen.getByTestId('free-file-notice')).toHaveTextContent(T('Session loaded from {file}.', { file: 'practice-session.json' }))
  })

  it('rejects a record that holds only the opponent’s moves', async () => {
    const user = await openFreeSandbox()
    const opponent = appendMove(createMatch({ mode: 'practice' }), {
      side: 'opponent', fig: 1, dots: [[10, 0]],
      timing: { requestedAt: '2026-12-04T10:00:00.000Z', answeredAt: '2026-12-04T10:00:01.000Z', responseMs: 1000, qualification: false },
    })
    ;(globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker = vi.fn(async () => [{
      name: 'opponent.json',
      getFile: async () => ({ name: 'opponent.json', text: async () => JSON.stringify(opponent) }) as unknown as File,
    }])

    await user.click(screen.getByTestId('free-load'))
    expect(await screen.findByText(T('Sandbox review shows your own moves only.'))).toBeInTheDocument()
    expect(screen.getByText(T('No moves yet — pick a figure and place it.'))).toBeInTheDocument()
  })
})
