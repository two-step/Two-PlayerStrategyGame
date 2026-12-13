// Dev/Test session file I/O: save/load the self+opponent matchlog bundle and
// reconstruct both boards from the canonical records.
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
  window.history.replaceState({}, '', '/')
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  delete (globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker
  delete (globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker
})

const T = (key: string) => translate('BY', key)

async function openDevtest() {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByTitle('Dev/test environment (TO_DO item 6)'))
  await screen.findByText(T('Flip the coin'), {}, { timeout: 10_000 })
  return user
}

function bundle(self = createMatch({ mode: 'practice' }), opponent = createMatch({ mode: 'practice' })) {
  return {
    format: 'puzzlestow-match-bundle',
    version: 1,
    supported: true,
    boardRows: 11,
    self,
    opponent,
  }
}

describe('DevTest — session save/load', () => {
  it('saves both canonical records through the system file dialog', async () => {
    let written = ''
    ;(globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker = async () => ({
      name: 'saved.json',
      createWritable: async () => ({
        write: async (data: string) => { written = data },
        close: async () => {},
      }),
    })
    const user = await openDevtest()
    await user.click(screen.getByTestId('devtest-save-session'))
    await waitFor(() => expect(screen.getByTestId('devtest-file-notice')).toHaveTextContent('Session saved to saved.json.'))
    const parsed = JSON.parse(written)
    expect(parsed.format).toBe('puzzlestow-match-bundle')
    expect(parsed.boardRows).toBe(11)
    expect(parsed.self.format).toBe('puzzlestow-match')
    expect(parsed.opponent.format).toBe('puzzlestow-match')
  })

  it('loads a bundle, verifies it and rebuilds both boards from the move log', async () => {
    const self = appendMove(createMatch({ mode: 'practice' }), {
      side: 'self',
      fig: 1,
      dots: [[10, 0]],
      timing: {
        requestedAt: '2026-12-04T10:00:00.000Z',
        answeredAt: '2026-12-04T10:00:01.000Z',
        responseMs: 1000,
        qualification: false,
      },
    })
    ;(globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker = async () => [{
      name: 'session.json',
      getFile: async () => new File([JSON.stringify(bundle(self))], 'session.json', { type: 'application/json' }),
    }]
    const user = await openDevtest()
    await user.click(screen.getByTestId('devtest-load-session'))
    await waitFor(() => expect(screen.getByTestId('devtest-file-notice')).toHaveTextContent('Session loaded from session.json.'))
    expect(screen.getByTestId('matchlog-json')).toHaveTextContent(self.moves[0].notation)
    // Sergey, 2026-12-14: the container's abbreviated load line follows the same
    // notation as the Telegram bot ("Загрузкі:" in the default BY locale).
    expect(screen.getByTestId('devtest-your-loads')).toHaveTextContent(`${T('Loads:')} 1`)
    expect(screen.queryByTestId('devtest-opponent-loads')).toBeNull()
    await user.click(screen.getByText(T('show engine internals')))
    expect(screen.getByText(/"usedForYou"/)).toHaveTextContent('1')
  })

  it('rejects a foreign JSON file without touching the game', async () => {
    ;(globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker = async () => [{
      name: 'foreign.json',
      getFile: async () => new File([JSON.stringify({ hello: 'world' })], 'foreign.json', { type: 'application/json' }),
    }]
    const user = await openDevtest()
    await user.click(screen.getByTestId('devtest-load-session'))
    await waitFor(() => expect(screen.getByTestId('devtest-file-notice')).toHaveTextContent('Failed to load: not a Dev/Test session bundle'))
  })
})
