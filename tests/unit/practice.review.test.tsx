// «Разборы» (Reviews) in Practice: load a saved self+opponent game, walk the
// combined timeline read-only, fork the live game from a chosen move (records
// truncated, engine answers anew), save the session, reject a foreign file.
// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import App from '../../src/App'
import { translate } from '../../src/lib/i18n'
import * as rules from '../../src/engine/rules'
import { appendMove, createMatch } from '../../src/lib/matchlog'
import type { Cell, MatchRecord, Side } from '../../src/lib/matchlog'
import { FIGURES } from './helpers'

type Row = Record<string, unknown>

function builder(result: { data: Row[] | null; error: { message: string; code?: string } | null }): Record<string, unknown> {
  const b: Record<string, unknown> = {}
  const chain = (): unknown => b
  for (const m of ['select', 'eq', 'order', 'limit', 'like', 'single', 'upsert', 'insert', 'update', 'delete']) b[m] = vi.fn(chain)
  b.then = (onFulfilled: (r: { data: Row[] | null; error: unknown }) => unknown) => Promise.resolve(result).then(onFulfilled)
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
  authState.session = { user: { id: 'u1', email: 'x@y.z' } }
  window.localStorage.clear()
  window.localStorage.setItem('ps_geo_prompt', 'done')
  window.localStorage.setItem('ps_novice_badge:u1', '1') // tutorial completed → Practice unlocked
  window.history.replaceState({}, '', '/')
  vi.spyOn(Math, 'random').mockReturnValue(0.1)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  delete (globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker
  delete (globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker
})

const T = (key: string, params?: Record<string, string>) => translate('BY', key, params)

function iso(second: number): string {
  return new Date(Date.UTC(2026, 11, 4, 10, 0, second)).toISOString()
}

function playMove(record: MatchRecord, side: Side, figId: number, second: number, filled: Set<string>): MatchRecord {
  const fig = FIGURES.find((f) => f.id === figId)!
  let lastError = ''
  for (const cells of rules.enumeratePlacements(fig, filled, 11)) {
    const dots = fig.dots.map((i) => [cells[i][0], cells[i][1]] as Cell)
    try {
      const next = appendMove(record, {
        side,
        fig: figId,
        dots,
        timing: { requestedAt: iso(second), answeredAt: iso(second + 1), responseMs: 1000, qualification: false },
      })
      next.moves[next.moves.length - 1].cells.forEach(([r, c]) => filled.add(`${r},${c}`))
      return next
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
  }
  throw new Error(`no legal placement for F${figId}: ${lastError}`)
}

/** self: F01@02, F03@04 · opponent: F02@03 — timeline: self1, opp1, self2. */
function buildFixture() {
  const filledYou = new Set<string>()
  const filledOpp = new Set<string>()
  const base = createMatch({ mode: 'practice', createdAt: iso(0) })
  let self = base
  let opponent = createMatch({ mode: 'practice', id: base.id, createdAt: iso(0) })
  self = playMove(self, 'self', 1, 2, filledYou)
  const self1Filled = new Set(self.moves[0].snapshotAfter)
  opponent = playMove(opponent, 'opponent', 2, 3, filledOpp)
  self = playMove(self, 'self', 3, 4, filledYou)
  return {
    self,
    opponent,
    self1Filled,
    bundle: { format: 'puzzlestow-match-bundle', version: 1, supported: true, boardRows: 11, self, opponent },
  }
}

function legalNotation(figId: number, filled: Set<string>): string {
  const fig = FIGURES.find((f) => f.id === figId)!
  const cells = rules.enumeratePlacements(fig, filled, 11)[0]
  return rules.formatNotation(fig.id, fig.dots.map((i) => ({ r: cells[i][0], c: cells[i][1] })), 11)
}

async function openPractice() {
  const user = userEvent.setup()
  render(<App />)
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 300))
    if (screen.queryByTitle(T('Sign out')) !== null) break
  }
  expect(screen.queryByTitle(T('Sign out'))).not.toBeNull()
  await user.click((await screen.findAllByText(T('Sandbox'))).find((el) => el.tagName === 'BUTTON')!)
  await user.click(await screen.findByText(T('Practice →')))
  await screen.findByText(T('ENGINE MATCH — UNRATED — built-in opponent on the local rules engine; server matches arrive with the multiplayer milestone.'))
  return user
}

describe('Practice — «Разборы» (review & fork)', () => {
  it('loads a saved game read-only, walks the timeline and continues from a chosen move', async () => {
    const { self, opponent, self1Filled, bundle } = buildFixture()
    const openPicker = vi.fn(async () => [{
      name: 'saved-game.json',
      getFile: async () => ({ name: 'saved-game.json', text: async () => JSON.stringify(bundle) }) as unknown as File,
    }])
    ;(globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker = openPicker
    const user = await openPractice()

    await user.click(screen.getByTestId('practice-load-session'))
    await screen.findByTestId('review-view')
    expect(screen.getByTestId('review-counter')).toHaveTextContent(T('Move {n} of {total}', { n: '3', total: '3' }))
    expect(screen.getByTestId('review-move-1')).toHaveTextContent(T('You'))
    expect(screen.getByTestId('review-move-1')).toHaveTextContent(self.moves[0].notation)
    expect(screen.getByTestId('review-move-2')).toHaveTextContent(T('Opponent'))
    expect(screen.getByTestId('review-move-2')).toHaveTextContent(opponent.moves[0].notation)
    expect(screen.getByTestId('review-move-3')).toHaveTextContent(self.moves[1].notation)

    // Hovering a move in the review log highlights that figure in its container.
    expect(document.querySelectorAll('[data-testid="piece-highlight"]')).toHaveLength(0)
    await user.hover(screen.getByTestId('review-move-1'))
    expect(document.querySelectorAll('[data-testid="piece-highlight"]').length).toBeGreaterThan(0)
    await user.unhover(screen.getByTestId('review-move-1'))
    expect(document.querySelectorAll('[data-testid="piece-highlight"]')).toHaveLength(0)

    // Step back: after the opponent's placement the opponent is the next to request.
    await user.click(screen.getByTestId('review-prev'))
    expect(screen.getByTestId('review-counter')).toHaveTextContent(T('Move {n} of {total}', { n: '2', total: '3' }))
    expect(screen.getByTestId('review-next-turn')).toHaveTextContent(T('Next: the opponent requests a figure for you.'))

    await user.click(screen.getByTestId('review-start'))
    expect(screen.getByTestId('review-counter')).toHaveTextContent(T('Move {n} of {total}', { n: '0', total: '3' }))
    expect(screen.getByTestId('review-next-turn')).toHaveTextContent(T('Start of the game.'))

    // Closing the review leaves the live game untouched.
    await user.click(screen.getByTestId('review-close'))
    expect(screen.queryByTestId('review-view')).toBeNull()
    expect(screen.queryByTestId('devtest-your-loads')).toBeNull()
    expect(screen.queryByTestId('devtest-opponent-loads')).toBeNull()

    // Reopen and fork from move 2 (after the opponent's first placement).
    await user.click(screen.getByTestId('practice-load-session'))
    await screen.findByTestId('review-view')
    await user.click(screen.getByTestId('review-move-2'))
    expect(screen.getByTestId('review-counter')).toHaveTextContent(T('Move {n} of {total}', { n: '2', total: '3' }))
    await user.click(screen.getByTestId('review-continue'))
    await waitFor(() => expect(screen.queryByTestId('review-view')).toBeNull())

    // Both boards are restored to the prefix: your second load was dropped.
    expect(screen.getByTestId('devtest-your-loads')).toHaveTextContent(`${T('Loads:')} 1`)
    expect(screen.getByTestId('devtest-opponent-loads')).toHaveTextContent(`${T('Loads:')} 2`)
    expect(screen.getByText(T('Continuing from move {n}.', { n: '2' }))).toBeInTheDocument()

    // The engine answers anew from the fork: it requests a figure for you…
    const incoming = await screen.findByText(/^F\d\d — /, { selector: 'p' }, { timeout: 10_000 })
    const figId = parseInt(incoming.textContent!.slice(1, 3), 10)
    // …and you place it on the restored board by notation.
    await user.type(screen.getByPlaceholderText(T('figure id + point(s)')), legalNotation(figId, self1Filled))
    await user.click(screen.getByText('SUBMIT'))
    await waitFor(() => expect(screen.getByDisplayValue(T('Placed. Choose a figure to request for the opponent.'))).toBeInTheDocument(), { timeout: 10_000 })
    expect(screen.getByTestId('devtest-your-loads')).toHaveTextContent(`${T('Loads:')} 1, ${figId}`)
    expect(screen.queryByText(/Matchlog rejected a move/)).toBeNull()
  }, 90_000)

  it('saves the practice session as a self+opponent bundle and rejects a foreign file', async () => {
    let written = ''
    const savePicker = vi.fn(async () => ({
      name: 'practice-session.json',
      createWritable: async () => ({
        write: async (data: string) => { written = data },
        close: async () => undefined,
      }),
    }))
    ;(globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker = savePicker
    const user = await openPractice()

    await user.click(screen.getByTestId('practice-save-session'))
    await waitFor(() => expect(screen.getByTestId('practice-file-notice')).toHaveTextContent(T('Session saved to {file}.', { file: 'practice-session.json' })))
    const suggested = (savePicker.mock.calls[0] as unknown as [{ suggestedName: string }])[0].suggestedName
    expect(suggested).toMatch(/^puzzlestow-practice-\d{4}-\d{2}-\d{2}\.json$/)
    const saved = JSON.parse(written)
    expect(saved.format).toBe('puzzlestow-match-bundle')
    expect(saved.version).toBe(1)
    expect(saved.boardRows).toBe(11)
    expect(saved.self.format).toBe('puzzlestow-match')
    expect(saved.opponent.format).toBe('puzzlestow-match')

    // A foreign file is rejected without opening the review or touching the game.
    ;(globalThis as { showOpenFilePicker?: unknown }).showOpenFilePicker = vi.fn(async () => [{
      name: 'foreign.json',
      getFile: async () => ({ name: 'foreign.json', text: async () => '{"hello":"world"}' }) as unknown as File,
    }])
    await user.click(screen.getByTestId('practice-load-session'))
    await waitFor(() => expect(screen.getByTestId('practice-file-notice')).toHaveTextContent(T('That file is not a valid puzzlestow-match record.')))
    expect(screen.queryByTestId('review-view')).toBeNull()
  }, 60_000)
})
