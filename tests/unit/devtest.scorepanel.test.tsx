// Dev/Test score panel identity (TO_DO 50): the signed-in player's profile avatar
// and nickname sit above the statistics; the built-in engine rival shows the
// branded PuzzleStow Bot avatar with the "PuzzleStow Bot" label.
// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import App from '../../src/App'
import { translate } from '../../src/lib/i18n'
import { byteaHexToDataUrl, profileDisplayName } from '../../src/lib/playerIdentity'
import { type PuzzleStowProfile } from '../../src/lib/supabaseClient'

type Row = Record<string, unknown>

function builder(result: { data: Row | Row[] | null; error: { message: string; code?: string } | null }): Record<string, unknown> {
  const b: Record<string, unknown> = {}
  const chain = (): unknown => b
  for (const m of ['select', 'eq', 'order', 'limit', 'like', 'single', 'upsert', 'insert', 'update', 'delete']) b[m] = vi.fn(chain)
  b.then = (onFulfilled: (r: unknown) => unknown) =>
    Promise.resolve(result).then(onFulfilled)
  return b
}

const profileRow: PuzzleStowProfile = {
  id: 'u1', name: 'Sergey', telegram_id: null, game_qualification: 'UnderLodar',
  nickname: 'StowMaster', use_nickname: true, subscribed_to_news: false, novice_badge: true,
  role: 'user', avatar: '\\x89504e470d0a1a0a', avatar_content_type: 'image/png',
  addr: null, longitude: null, latitude: null, birth: null,
  agreed_to_terms_at: '2026-01-01', created_at: '2026-01-01',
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
    from: (table: string) => table === 'users'
      ? builder({ data: { ...profileRow } as Row, error: null })
      : table === 'games'
        ? builder({ data: [
            { player_a_id: 'u1', player_b_id: 'u2', winner_side: 'A' },
            { player_a_id: 'u2', player_b_id: 'u1', winner_side: 'B' },
            { player_a_id: 'u1', player_b_id: 'u2', winner_side: 'B' },
          ] as Row[], error: null })
        : builder({ data: [], error: null }),
  },
}))

class FakeAudio {
  loop = false
  volume = 1
  src = ''
  paused = true
  async play() { this.paused = false; return undefined }
  pause() { this.pauseState() }
  private pauseState() { this.paused = true }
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
})

const T = (key: string) => translate('BY', key)

describe('printPlay identity helpers (TO_DO 50)', () => {
  it('bytea hex becomes a data URL and malformed input yields null', () => {
    expect(byteaHexToDataUrl('\\x89504e47', 'image/png')).toBe('data:image/png;base64,iVBORw==')
    expect(byteaHexToDataUrl('\\x0g', 'image/png')).toBeNull()
    expect(byteaHexToDataUrl(null)).toBeNull()
  })

  it('nickname follows the profile use_nickname toggle', () => {
    expect(profileDisplayName({ ...profileRow, use_nickname: true }, 'You')).toBe('StowMaster')
    expect(profileDisplayName({ ...profileRow, use_nickname: false }, 'You')).toBe('Sergey')
    expect(profileDisplayName(null, 'You')).toBe('You')
  })
})

describe('Dev/Test score panel (TO_DO 50)', () => {
  it('renders the player avatar and nickname above the statistics and the bot avatar', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByTitle('Dev/test environment (TO_DO item 6)'))
    await screen.findByText(T('Flip the coin'), {}, { timeout: 10_000 })

    const you = screen.getByTestId('score-you')
    const opponent = screen.getByTestId('score-opponent')

    await waitFor(() => expect(you).toHaveTextContent('StowMaster'))
    expect(you.querySelector('img')).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=')
    expect(you).toHaveTextContent('UnderLodar')
    await waitFor(() => expect(you).toHaveTextContent('W 2'))
    expect(you).toHaveTextContent('L 1')
    expect(you).toHaveTextContent(T('SCORE'))
    expect(you).toHaveTextContent('0:0')
    expect(opponent).toHaveTextContent(T('PuzzleStow Bot'))
    expect(opponent.querySelector('img')).toHaveAttribute('src', '/bot-avatar.jpg')
    expect(opponent).toHaveTextContent(T('SCORE'))
  }, 30_000)
})
