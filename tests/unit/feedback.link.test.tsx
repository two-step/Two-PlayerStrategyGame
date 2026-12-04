// Feedback entry point (TO_DO.docx 119, first slice): the mailto: helper and
// its production placement. The link must work for a signed-out visitor and on
// every page — it is deliberately NOT behind import.meta.env.DEV.
// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../src/App'
import '@testing-library/jest-dom/vitest'
import { translate } from '../../src/lib/i18n'
import { SUPPORT_EMAIL, feedbackMailto } from '../../src/lib/feedback'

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

const authState = { session: null as null | { user: { id: string; email: string } } }
vi.mock('../../src/lib/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: authState.session } }),
      onAuthStateChange: (_e: string, cb?: (e: string, s: unknown) => void) => {
        if (cb) queueMicrotask(() => cb('INITIAL_SESSION', authState.session))
        return { data: { subscription: { unsubscribe() {} } } }
      },
      signOut: async () => ({ error: null }),
    },
    from: (table: string) =>
      table === 'users'
        ? builder({ data: null, error: { code: 'PGRST116', message: 'no rows' } })
        : builder({ data: [], error: null }),
  },
}))

class FakeAudio {
  loop = false
  volume = 1
  src = ''
  paused = true
  private attrs = new Map<string, string>()
  play() { this.paused = false; return Promise.resolve(undefined) }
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
  authState.session = null
  window.localStorage.clear()
  window.localStorage.setItem('ps_geo_prompt', 'done')
})
afterEach(() => cleanup())

const T = (key: string) => translate('BY', key)

describe('mailto helper', () => {
  it('addresses the public support mailbox and percent-encodes the subject', () => {
    expect(SUPPORT_EMAIL).toBe('support@puzzlestow.com')
    expect(feedbackMailto('PuzzleStow feedback'))
      .toBe('mailto:support@puzzlestow.com?subject=PuzzleStow%20feedback')
    expect(feedbackMailto('Отзыв / идея?')).toContain(encodeURIComponent('Отзыв / идея?'))
  })
})

describe('feedback link in the production UI', () => {
  it('is reachable on the home page both as a floating control and in the footer', async () => {
    render(<App />)
    const floating = await screen.findByTestId('feedback-button')
    expect(floating).toHaveAttribute('href', feedbackMailto(T('PuzzleStow feedback')))
    expect(floating).toHaveAttribute('aria-label', T('Send us feedback'))
    expect(floating.querySelector('svg')).not.toBeNull()
    expect(screen.getAllByRole('link').filter(a => a.getAttribute('href') === floating.getAttribute('href')).length)
      .toBeGreaterThanOrEqual(2)
  })

  it('stays available on an inner page and on the auth page', async () => {
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByTestId('feedback-button')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: T('Rules') })[0])
    expect(screen.getByTestId('feedback-button')).toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: T('Sign In') })[0])
    expect(await screen.findByTestId('feedback-button')).toBeInTheDocument()
  })
})
