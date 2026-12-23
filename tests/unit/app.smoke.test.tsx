// App smoke tests (TO_DO 45, site coverage leg): every page renders under a stubbed
// Supabase client (logged-out session), navigation switches pages, and the rated-games
// gate shows for anonymous visitors. Deep game interactions stay on the engine tests.
// @vitest-environment jsdom
import { afterEach, afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../src/App'
import '@testing-library/jest-dom/vitest'
import { translate } from '../../src/lib/i18n'

type Row = Record<string, unknown>

function builder(result: { data: Row | Row[] | null; error: { message: string; code?: string } | null }): Record<string, unknown> {
  const b: Record<string, unknown> = {}
  const chain = (): unknown => b
  for (const m of ['select', 'eq', 'order', 'limit', 'like', 'single', 'upsert', 'insert', 'update', 'delete']) {
    b[m] = vi.fn(chain)
  }
  b.then = (onFulfilled: (r: { data: Row | Row[] | null; error: unknown }) => unknown) =>
    Promise.resolve(result).then(onFulfilled)
  return b
}

const authState = { session: null as null | { user: { id: string; email: string } } }
const usersState = {
  profile: null as Row | null,
  updates: [] as Array<{ patch: Record<string, unknown>; column?: string; value?: unknown }>,
}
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
    from: (table: string) => {
      if (table === 'users') {
        const b = builder(usersState.profile
          ? { data: usersState.profile, error: null }
          : { data: null, error: { code: 'PGRST116', message: 'no rows' } })
        b.update = vi.fn((patch: Record<string, unknown>) => {
          const call: { patch: Record<string, unknown>; column?: string; value?: unknown } = { patch }
          usersState.updates.push(call)
          b.eq = vi.fn((column: string, value: unknown) => { call.column = column; call.value = value; return b })
          return b
        })
        return b
      }
      return builder({ data: [], error: null })
    },
  },
}))

// jsdom has no Audio element (useSiteMusic constructs one at mount).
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
  // No real network in tests: geo detection rejects (caught → null → no gate modal).
  originalFetch = globalThis.fetch
  globalThis.fetch = (async () => { throw new TypeError('offline') }) as typeof fetch
  vi.stubGlobal('Audio', FakeAudio as unknown as typeof Audio)
  window.localStorage.setItem('ps_geo_prompt', 'done') // suppress the language-gate modal
})
afterAll(() => {
  globalThis.fetch = originalFetch
  vi.unstubAllGlobals()
})
beforeEach(() => {
  authState.session = null
  usersState.profile = null
  usersState.updates.length = 0
  window.localStorage.clear()
  window.localStorage.setItem('ps_geo_prompt', 'done')
  // Practice is badge-gated; the workbench smoke tests exercise an earned account.
  window.localStorage.setItem('ps_novice_badge:u1', '1')
})
afterEach(() => cleanup())

// BY is the default viewing language; labels are asserted through the same dictionary
// the UI renders, so the test documents the live strings rather than guesses.
const T = (key: string) => translate('BY', key)
const last = (els: HTMLElement[]) => els[els.length - 1]

describe('App: signed-in renders the game workbenches', () => {
  it('a session unlocks the rated play page (timers off per the MVP flag default)', async () => {
    authState.session = { user: { id: 'u1', email: 'x@y.z' } }
    const user = userEvent.setup()
    render(<App />)
    // The session effect resolves asynchronously — poll until the sign-out control
    // appears (waitFor's act-wrapped callback raced the auth effect in practice).
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 300))
      if (screen.queryByTitle(T('Sign out')) !== null) break
    }
    expect(screen.queryByTitle(T('Sign out'))).not.toBeNull()
    await user.click((await screen.findAllByText(T('Play'))).find(el => el.tagName === 'BUTTON')!)
    expect(await screen.findByDisplayValue(T('You have no scheduled games.'))).toBeInTheDocument()
  })

  it('a badged member reopens the Sandbox in free mode, not at tutorial step 1', async () => {
    authState.session = { user: { id: 'u1', email: 'x@y.z' } }
    const user = userEvent.setup()
    render(<App />)
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 300))
      if (screen.queryByTitle(T('Sign out')) !== null) break
    }
    expect([...document.querySelectorAll('[role="tab"]')].map(el => el.textContent))
      .toEqual([T('Rated Play'), T('Practice'), T('Sandbox')])
    await user.click((await screen.findAllByText(T('Sandbox'))).find(el => el.tagName === 'BUTTON')!)
    expect(await screen.findByText(T('MY FIGURES — ONE SET OF 27'))).toBeInTheDocument()
    expect(screen.queryByText(T('STEP 1 OF 10 — THE GOAL'))).toBeNull()
    // One horizontal row, strictly container → legend → figure bank → selected.
    const row = document.querySelector('[data-panel="container"]')!.parentElement!
    expect([...row.children].map(el => el.getAttribute('data-panel')))
      .toEqual(['container', 'legend', 'figures', 'selected'])
    expect(row.className).toContain('ps-sandbox-row')
    expect(row.className).toContain('flex-nowrap')
    // The tutorial is still available on demand for a badged player.
    await user.click(screen.getByText(T('Restart tutorial')))
    expect(await screen.findByText(T('STEP 1 OF 10 — THE GOAL'))).toBeInTheDocument()
  })

  it('a profile novice_badge unlocks the free Sandbox without any local fallback', async () => {
    window.localStorage.removeItem('ps_novice_badge:u1')
    usersState.profile = {
      id: 'u1', name: 'Novice Player', role: 'Player', game_qualification: 'UnderLodar',
      telegram_id: null, nickname: null, use_nickname: false, subscribed_to_news: false,
      novice_badge: true, avatar: null, avatar_content_type: null, addr: null,
      longitude: null, latitude: null, birth: null, agreed_to_terms_at: '2026-01-01T00:00:00Z',
      created_at: '2026-01-01T00:00:00Z',
    }
    authState.session = { user: { id: 'u1', email: 'x@y.z' } }
    const user = userEvent.setup()
    render(<App />)
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 300))
      if (screen.queryByTitle(T('Sign out')) !== null) break
    }
    expect(screen.queryByTitle(T('Sign out'))).not.toBeNull()
    await user.click((await screen.findAllByText(T('Sandbox'))).find(el => el.tagName === 'BUTTON')!)
    expect(await screen.findByText(T('MY FIGURES — ONE SET OF 27'))).toBeInTheDocument()
    expect(screen.queryByText(T('STEP 1 OF 10 — THE GOAL'))).toBeNull()
  })

  it('a legacy local badge syncs into a loaded profile when novice_badge is false', async () => {
    usersState.profile = {
      id: 'u1', name: 'Legacy Player', role: 'Player', game_qualification: 'UnderLodar',
      telegram_id: null, nickname: null, use_nickname: false, subscribed_to_news: false,
      novice_badge: false, avatar: null, avatar_content_type: null, addr: null,
      longitude: null, latitude: null, birth: null, agreed_to_terms_at: '2026-01-01T00:00:00Z',
      created_at: '2026-01-01T00:00:00Z',
    }
    authState.session = { user: { id: 'u1', email: 'x@y.z' } }
    render(<App />)
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 300))
      if (usersState.updates.length > 0) break
    }
    expect(usersState.updates).toContainEqual({ patch: { novice_badge: true }, column: 'id', value: 'u1' })
  })

  it('a session unlocks the practice page (engine match workbench)', async () => {
    authState.session = { user: { id: 'u1', email: 'x@y.z' } }
    const user = userEvent.setup()
    render(<App />)
    // The session effect resolves asynchronously — poll until the sign-out control
    // appears (waitFor's act-wrapped callback raced the auth effect in practice).
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 300))
      if (screen.queryByTitle(T('Sign out')) !== null) break
    }
    expect(screen.queryByTitle(T('Sign out'))).not.toBeNull()
    // Practice is reachable only from the Sandbox (Sergey, 2026-12-03).
    await user.click((await screen.findAllByText(T('Sandbox'))).find(el => el.tagName === 'BUTTON')!)
    await user.click(await screen.findByText(T('Practice →')))
    expect(await screen.findByDisplayValue(T('Flip the coin to decide who requests first.'))).toBeInTheDocument()
  })

  it('signed-in without the Novice badge sees the tutorial gate instead of Practice', async () => {
    window.localStorage.removeItem('ps_novice_badge:u1')
    authState.session = { user: { id: 'u1', email: 'x@y.z' } }
    const user = userEvent.setup()
    render(<App />)
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 300))
      if (screen.queryByTitle(T('Sign out')) !== null) break
    }
    // Practice is reachable only from the Sandbox (Sergey, 2026-12-03).
    await user.click((await screen.findAllByText(T('Sandbox'))).find(el => el.tagName === 'BUTTON')!)
    await user.click(await screen.findByText(T('Practice →')))
    expect(await screen.findByText(T('Finish the Sandbox tutorial first'))).toBeInTheDocument()
    expect(screen.queryByText(T('Flip the coin'))).toBeNull()
    await user.click(screen.getByText(T('Go to Sandbox tutorial')))
    expect(await screen.findByText(T('STEP 1 OF 10 — THE GOAL'))).toBeInTheDocument()
  })

  it('signed-in without the Novice badge sees the tutorial gate in Rated Play too', async () => {
    window.localStorage.removeItem('ps_novice_badge:u1')
    authState.session = { user: { id: 'u1', email: 'x@y.z' } }
    const user = userEvent.setup()
    render(<App />)
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 300))
      if (screen.queryByTitle(T('Sign out')) !== null) break
    }
    await user.click(screen.getAllByText(T('Enter →')).filter(el => el.tagName === 'BUTTON')[0])
    expect(await screen.findByText(T('Finish the Sandbox tutorial first'))).toBeInTheDocument()
    expect(screen.getByText(T('Rated Play unlocks with the «Новичок» badge, awarded when you complete the 10-step tutorial.'))).toBeInTheDocument()
    expect(screen.queryByDisplayValue(T('You have no scheduled games.'))).toBeNull()
  })
})

describe('App: logged-out smoke over every page', () => {
  it('home renders the nav and the hero', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getAllByText(T('Figures')).length).toBeGreaterThan(0))
    expect(screen.getAllByText('PUZZLESTOW').length).toBeGreaterThan(0)
    expect(screen.getByText(T('Strategy. Geometry. Honest play.'))).toBeInTheDocument()
  })

  it('hero game-mode tabs keep the same three labels for every visitor', async () => {
    const user = userEvent.setup()
    render(<App />)
    await waitFor(() => expect(screen.getAllByText(T('Figures')).length).toBeGreaterThan(0))
    const tabLabels = [T('Rated Play'), T('Practice'), T('Sandbox')]
    const readTabs = () => [...document.querySelectorAll('[role="tab"]')].map(el => el.textContent)
    expect(readTabs()).toEqual(tabLabels)
    // Each tab opens its real page; the sign-in explanation lives INSIDE the page.
    await user.click(screen.getByRole('tab', { name: tabLabels[0] }))
    expect(await screen.findByText(T('Sign in to play rated matches'))).toBeInTheDocument()
    await user.click(screen.getAllByText('PUZZLESTOW')[0].closest('button')!)
    await user.click(screen.getByRole('tab', { name: tabLabels[1] }))
    expect(await screen.findByText(T('Sign in to play Practice'))).toBeInTheDocument()
    await user.click(screen.getAllByText('PUZZLESTOW')[0].closest('button')!)
    await user.click(screen.getByRole('tab', { name: tabLabels[2] }))
    expect(await screen.findByText(T('Sign in to use the Sandbox'))).toBeInTheDocument()
  })

  it('nav reaches Figures, Rules, Lore and Print&Play', async () => {
    const user = userEvent.setup()
    render(<App />)
    for (const [label, marker] of [
      [T('Figures'), T('All 27 Figures')],
      [T('Rules'), T('No piece may float. Every cell must rest on base row A or be supported by a previously placed cell below it.')],
      [T('Lore'), T('— THE LEGEND OF THE LODARS —')],
      [T('Print & Play'), T('Download Cut-Out Figures (print, cut, play)')],
    ] as const) {
      await user.click(last(await screen.findAllByText(label)))
      expect(await screen.findAllByText(marker, { exact: false }).then(els => els.length)).toBeGreaterThan(0)
    }
  })

  it('the first reference dot is red and explained on the figures catalog', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(last(await screen.findAllByText(T('Figures'))))
    expect(await screen.findByText(T('All 27 Figures'))).toBeInTheDocument()
    expect(screen.getByText(T('Red dot = first point (left in the original figure)'))).toBeInTheDocument()
    expect(document.querySelectorAll('svg circle[fill="#D6456F"]').length).toBeGreaterThan(0)
  })

  it('rated mode is inactive for guests; Practice and Sandbox previews show the real pages', async () => {
    const user = userEvent.setup()
    render(<App />)
    // Sergey, 2026-12-03: no Play button before login, and the rated card is inert.
    expect(screen.queryAllByText(T('Play')).filter(el => el.tagName === 'BUTTON')).toHaveLength(0)
    expect(screen.getByText(T('Sign in required'))).toBeInTheDocument()
    // Practice opens the gate for guests, with the real workbench behind it.
    const enterButtons = screen.getAllByText(T('Enter →')).filter(el => el.tagName === 'BUTTON')
    expect(enterButtons.length).toBeGreaterThanOrEqual(2)
    await user.click(enterButtons[0])
    expect(await screen.findByText(T('Sign in to play Practice'))).toBeInTheDocument()
    expect(await screen.findByDisplayValue(T('Flip the coin to decide who requests first.'))).toBeInTheDocument()
    await user.click(screen.getAllByText('PUZZLESTOW')[0].closest('button')!)
    await user.click((await screen.findAllByText(T('Sandbox'))).find(el => el.tagName === 'BUTTON')!)
    expect(await screen.findByText(T('Sign in to use the Sandbox'))).toBeInTheDocument()
    // The gate sits over the REAL 10-step tutorial page, not an old stub.
    expect(await screen.findByText(/КРОК 1 З 10 —/)).toBeInTheDocument()
    expect(screen.getByText(T('A 10-step guided tutorial: your first placement, notation, the step-height rule, fair play and strategy explained live'))).toBeInTheDocument()
    expect(screen.queryByText(/4-step guided tutorial/)).toBeNull()
  })

  it('game modes stay as Home tabs, not top-nav links', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getAllByText(T('Figures')).length).toBeGreaterThan(0))
    const nav = document.querySelector('nav')!
    for (const label of [T('Rated Play'), T('Practice'), T('Sandbox')]) {
      expect([...nav.querySelectorAll('button')].some(el => el.textContent === label)).toBe(false)
    }
    // The three mode cards are still there for guests.
    expect(screen.getAllByText(T('Rated Play')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(T('Practice')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(T('Sandbox')).length).toBeGreaterThan(0)
  })

  it('sign-in page renders the auth form', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(last(await screen.findAllByText(T('Sign In / Sign Up'))))
    await screen.findByText(T('Sign In'), { selector: 'h2' })
  })

  it('the DevTest entry opens the test environment', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByTitle('Dev/test environment (TO_DO item 6)'))
    await screen.findByText(T('DEV / TEST ENVIRONMENT — local engine only, not the production server (TO_DO.docx items 6-8)'))
  })

  it('the language switcher flips the viewing language live', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findAllByText(T('Figures'))
    await user.click(screen.getByRole('button', { name: 'EN' }))
    await waitFor(() => expect(screen.getAllByText(translate('EN', 'Figures')).length).toBeGreaterThan(0))
    expect(window.localStorage.getItem('ps_lang')).toBe('EN')
  })
})
