// Telegram Mini App PvP screen (`/tg-pvp`): lobby, invite code, order/place/pass,
// fair-play verdict, spectator read-only mode and the finished result.
// The Supabase client is stubbed at `functions.invoke`; the screen keeps the real
// `src/lib/pvp.ts` helpers and the real shared rules engine.
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))

vi.mock('../../src/lib/supabaseClient', () => ({
  supabase: { functions: { invoke: (...args: unknown[]) => invoke(...args) } },
}))

import { MiniAppPvp } from '../../src/MiniAppPvp'
import type { PvpStateView, PvpView } from '../../src/lib/pvp'
import { translate } from '../../src/lib/i18n'

const T = (key: string, params?: Record<string, string | number>) => translate('EN', key, params)
const T_RU = (key: string) => translate('RU', key)
const ALL_IDS = Array.from({ length: 27 }, (_, i) => i + 1)
const INIT_DATA = 'query_id=1&user=%7B%22id%22%3A1%7D&auth_date=1&hash=abc'

function emptyBoard(): PvpStateView['boards']['A'] {
  return { filled: [], pieces: [], closedRows: [], closedCols: [], score: 0 }
}

function makeState(over: Partial<PvpStateView> = {}): PvpStateView {
  return {
    gameId: 'g1',
    code: 'ABC234',
    status: 'active',
    mode: 'tg_pvp',
    rows: 11,
    stage: 'order',
    turn: 'A',
    pending: null,
    boards: { A: emptyBoard(), B: emptyBoard() },
    available: { A: [...ALL_IDS], B: [...ALL_IDS] },
    lastGivenFigureId: null,
    scores: { A: 0, B: 0 },
    moves: [],
    result: null,
    rev: 'r1',
    ...over,
  }
}

function makeView(over: Partial<PvpView> = {}, stateOver: Partial<PvpStateView> = {}): PvpView {
  return {
    role: 'player',
    side: 'A',
    players: { A: { name: 'Ann', telegramId: 1 }, B: { name: 'Bob', telegramId: 2 } },
    spectators: 0,
    state: makeState(stateOver),
    ...over,
  }
}

function setWebApp(opts: { initData?: string | null; startParam?: string; lang?: string } = {}) {
  const webApp = {
    initData: opts.initData === null ? '' : (opts.initData ?? INIT_DATA),
    initDataUnsafe: { start_param: opts.startParam, user: { id: 1, language_code: opts.lang ?? 'en' } },
    ready: vi.fn(),
    expand: vi.fn(),
    setHeaderColor: vi.fn(),
    setBackgroundColor: vi.fn(),
    openTelegramLink: vi.fn(),
  }
  ;(window as unknown as { Telegram?: unknown }).Telegram = { WebApp: webApp }
  return webApp
}

function calls(action: string): Record<string, unknown>[] {
  return invoke.mock.calls
    .filter(([, opts]) => (opts as { body?: { action?: string } })?.body?.action === action)
    .map(([, opts]) => (opts as { body: Record<string, unknown> }).body)
}

function openSaved(view: PvpView) {
  currentView = view
  window.localStorage.setItem('ps_pvp_game', view.state.gameId)
}

let currentView: PvpView = makeView()

beforeEach(() => {
  window.localStorage.clear()
  window.history.pushState({}, '', '/tg-pvp')
  invoke.mockReset()
  currentView = makeView()
  invoke.mockImplementation(async () => ({ data: currentView, error: null }))
})

afterEach(() => {
  cleanup()
  delete (window as unknown as { Telegram?: unknown }).Telegram
  window.localStorage.clear()
  window.history.pushState({}, '', '/')
})

describe('MiniAppPvp: boot and lobby', () => {
  it('asks to open the page from the Telegram bot when initData is missing', async () => {
    setWebApp({ initData: null })
    render(<MiniAppPvp />)
    expect(await screen.findByTestId('pvp-no-telegram')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: T('Open the bot') })).toHaveAttribute('href', 'https://t.me/puzzlestow_bot')
    expect(calls('state')).toHaveLength(0)
  })

  it('prefers the bot language from the Mini App URL over Telegram language_code', async () => {
    window.history.pushState({}, '', '/tg-pvp?lang=ru')
    setWebApp({ lang: 'en' })
    render(<MiniAppPvp />)
    expect(await screen.findByTestId('pvp-create')).toHaveTextContent(T_RU('Create PvP game'))
  })

  it('prefers the invite code from the Mini App URL when initData has no start_param', async () => {
    window.history.pushState({}, '', '/tg-pvp?startapp=XYZ789')
    setWebApp()
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-game')
    expect(calls('join')).toHaveLength(1)
    expect(calls('join')[0].code).toBe('XYZ789')
  })

  it('creates a game from the lobby and shows the invite code and link', async () => {
    setWebApp()
    const user = userEvent.setup()
    render(<MiniAppPvp />)
    expect(await screen.findByTestId('pvp-lobby')).toBeInTheDocument()

    currentView = makeView({}, { status: 'waiting', stage: 'waiting', turn: null })
    await user.click(screen.getByTestId('pvp-create'))

    expect(await screen.findByTestId('pvp-waiting')).toBeInTheDocument()
    expect(calls('create')).toHaveLength(1)
    expect(screen.getByTestId('pvp-code')).toHaveTextContent('ABC234')
    expect(screen.getByText('https://t.me/puzzlestow_bot?startapp=ABC234')).toBeInTheDocument()
    expect(window.localStorage.getItem('ps_pvp_game')).toBe('g1')
  })

  it('leaves a waiting game and creates a fresh one with a new code', async () => {
    setWebApp()
    const user = userEvent.setup()
    openSaved(makeView({}, { status: 'waiting', stage: 'waiting', turn: null }))
    render(<MiniAppPvp />)
    expect(await screen.findByTestId('pvp-waiting')).toBeInTheDocument()

    await user.click(screen.getByTestId('pvp-new-waiting'))
    expect(await screen.findByTestId('pvp-lobby')).toBeInTheDocument()
    expect(window.localStorage.getItem('ps_pvp_game')).toBeNull()

    currentView = makeView({}, { code: 'XYZ789', status: 'waiting', stage: 'waiting', turn: null })
    await user.click(screen.getByTestId('pvp-create'))
    expect(await screen.findByTestId('pvp-code')).toHaveTextContent('XYZ789')
  })

  it('rejects a malformed code and joins with a valid one', async () => {
    setWebApp()
    const user = userEvent.setup()
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-lobby')

    const input = screen.getByTestId('pvp-code-input')
    await user.type(input, 'ab')
    await user.click(screen.getByTestId('pvp-join'))
    expect(await screen.findByTestId('pvp-error')).toHaveTextContent(T('Enter a valid game code.'))
    expect(calls('join')).toHaveLength(0)

    await user.clear(input)
    await user.type(input, 'abc234')
    expect(input).toHaveValue('ABC234')
    await user.click(screen.getByTestId('pvp-join'))

    expect(await screen.findByTestId('pvp-game')).toBeInTheDocument()
    expect(calls('join')[0]).toMatchObject({ action: 'join', code: 'ABC234' })
  })

  it('auto-joins by the startapp parameter on boot', async () => {
    setWebApp({ startParam: 'abc234' })
    currentView = makeView()
    render(<MiniAppPvp />)
    expect(await screen.findByTestId('pvp-game')).toBeInTheDocument()
    expect(calls('join')[0]).toMatchObject({ action: 'join', code: 'ABC234' })
    expect(calls('state')).toHaveLength(0)
  })
})

describe('MiniAppPvp: player moves', () => {
  it('requests a figure for the opponent only after confirmation', async () => {
    setWebApp()
    openSaved(makeView({}, { stage: 'order', turn: 'A', lastGivenFigureId: 3 }))
    const user = userEvent.setup()
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-order')

    expect(screen.getByTestId('pvp-fig-3')).toBeDisabled()
    expect(screen.getByTestId('pvp-fig-5')).not.toBeDisabled()
    // Each order button shows the figure shape + reference dots, not just the number.
    expect(screen.getByTestId('pvp-fig-5').querySelector('svg')).not.toBeNull()
    expect(screen.getByTestId('pvp-fig-5')).toHaveTextContent('05')

    await user.click(screen.getByTestId('pvp-fig-5'))
    expect(screen.getByTestId('pvp-order-confirm')).toBeInTheDocument()
    expect(calls('order')).toHaveLength(0)

    currentView = makeView({}, {
      stage: 'place',
      turn: 'A',
      pending: { side: 'A', figureId: 5 },
      lastGivenFigureId: 5,
      available: { A: [...ALL_IDS], B: ALL_IDS.filter((id) => id !== 5) },
      rev: 'r2',
    })
    await user.click(screen.getByTestId('pvp-order-yes'))

    expect(calls('order')[0]).toMatchObject({ action: 'order', gameId: 'g1', figureId: 5 })
    expect(await screen.findByTestId('pvp-place')).toBeInTheDocument()
  })

  it('places the pending figure by tapping its reference cell', async () => {
    setWebApp()
    openSaved(makeView({}, {
      stage: 'place',
      turn: 'A',
      pending: { side: 'A', figureId: 1 },
      available: { A: [...ALL_IDS], B: ALL_IDS.filter((id) => id !== 1) },
    }))
    const user = userEvent.setup()
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-place')

    const submit = screen.getByTestId('pvp-place-submit')
    expect(submit).toBeDisabled()

    // Figure 01 is the monomino: one reference dot. The board svg lists cells in
    // row-major order (r=0 top … r=10 = row A bottom); cell A0 is the last row, col 0.
    const boardA = screen.getByTestId('pvp-board-A')
    const cells = boardA.querySelector('svg')!.querySelectorAll('g')
    const cellA0 = cells[10 * 15 + 0]
    expect(cellA0).toBeDefined()
    fireEvent.click(cellA0)

    await waitFor(() => expect(submit).not.toBeDisabled())
    currentView = makeView({}, {
      stage: 'order',
      turn: 'A',
      lastGivenFigureId: 1,
      available: { A: [...ALL_IDS], B: ALL_IDS.filter((id) => id !== 1) },
      rev: 'r2',
    })
    await user.click(submit)

    expect(calls('place')[0]).toMatchObject({ action: 'place', gameId: 'g1', notation: '01A0' })
    expect(await screen.findByTestId('pvp-order')).toBeInTheDocument()
  })

  it('previews the second point on mouse hover (desktop Telegram)', async () => {
    setWebApp()
    openSaved(makeView({}, {
      stage: 'place',
      turn: 'A',
      pending: { side: 'A', figureId: 2 },
      available: { A: [...ALL_IDS], B: ALL_IDS.filter((id) => id !== 2) },
    }))
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-place')

    const cells = screen.getByTestId('pvp-board-A').querySelector('svg')!.querySelectorAll('g')
    const cell = (r: number, c: number) => cells[r * 15 + c]
    const ghostRects = () => screen.getByTestId('pvp-board-A').querySelectorAll('rect[stroke-dasharray="3 2"]')

    // Domino F02: dot1 at A0 (r=10,c=0), dot2 at A1 (r=10,c=1) → horizontal on ground.
    fireEvent.click(cell(10, 0))
    expect(ghostRects()).toHaveLength(0)
    fireEvent.mouseEnter(cell(10, 1))
    expect(ghostRects()).toHaveLength(2)
    fireEvent.mouseLeave(cell(10, 1))
    expect(ghostRects()).toHaveLength(0)
  })

  it('downloads a canonical review bundle mid-game and finds the review action', async () => {
    setWebApp()
    const bundle = { format: 'puzzlestow-match-bundle', version: 1, supported: true, boardRows: 11, self: {}, opponent: {} }
    openSaved(makeView({}, {
      stage: 'place',
      turn: 'A',
      pending: { side: 'A', figureId: 1 },
      moves: [{
        id: 'm1', sequenceNo: 1, side: 'B', requestedBySide: 'A', figureId: 1,
        notation: '01A0', status: 'valid', overhangPct: 0, closedRows: [], createdAt: null,
      }],
    }))
    const click = vi.fn()
    const origCreate = URL.createObjectURL
    const origRevoke = URL.revokeObjectURL
    URL.createObjectURL = vi.fn(() => 'blob:test')
    URL.revokeObjectURL = vi.fn()
    const origClick = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = click
    const user = userEvent.setup()
    try {
      render(<MiniAppPvp />)
      await screen.findByTestId('pvp-moves')
      invoke.mockImplementation(async (name, opts) => {
        if ((opts as { body?: { action?: string } })?.body?.action === 'review') return { data: { bundle }, error: null }
        return { data: currentView, error: null }
      })
      await user.click(screen.getByTestId('pvp-download-review'))
      await waitFor(() => expect(calls('review')).toHaveLength(1))
      expect(click).toHaveBeenCalled()
      expect(String((URL.createObjectURL as ReturnType<typeof vi.fn>).mock.calls[0][0])).toBeDefined()
    } finally {
      URL.createObjectURL = origCreate
      URL.revokeObjectURL = origRevoke
      HTMLAnchorElement.prototype.click = origClick
    }
  })

  it('asks to confirm a pass and shows the loss result', async () => {
    setWebApp()
    openSaved(makeView({}, {
      stage: 'place',
      pending: { side: 'A', figureId: 1 },
    }))
    const user = userEvent.setup()
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-place')

    expect(screen.queryByTestId('pvp-pass-yes')).not.toBeInTheDocument()
    await user.click(screen.getByTestId('pvp-pass'))
    expect(screen.getByTestId('pvp-pass-yes')).toBeInTheDocument()
    expect(calls('pass')).toHaveLength(0)

    currentView = makeView({}, {
      status: 'finished',
      stage: 'finished',
      turn: null,
      result: { winner: 'B', reason: 'pass' },
      scores: { A: 0, B: 5 },
      rev: 'r2',
    })
    await user.click(screen.getByTestId('pvp-pass-yes'))

    expect(calls('pass')[0]).toMatchObject({ action: 'pass', gameId: 'g1' })
    const result = await screen.findByTestId('pvp-result')
    expect(result).toHaveTextContent(T('You lose.'))
    expect(result).toHaveTextContent(T('Pass — no legal placement.'))
    expect(result).toHaveTextContent('0 : 5')
  })

  it('judges an overhang request: approve and decline', async () => {
    setWebApp()
    const fairPlayView = () => makeView({}, {
      stage: 'fair_play',
      turn: 'A',
      pending: {
        side: 'B',
        figureId: 17,
        fairPlay: {
          moveId: 'm1',
          overhangPct: 67,
          notation: '17A0C2',
          cells: [[10, 0], [9, 0], [9, 1], [10, 1], [10, 2]],
          judge: 'A',
        },
      },
      moves: [{
        id: 'm1', sequenceNo: 1, side: 'B', requestedBySide: 'A', figureId: 17,
        notation: '17A0C2', status: 'pending_fair_play', overhangPct: 67, closedRows: [], createdAt: null,
      }],
    })
    openSaved(fairPlayView())
    const user = userEvent.setup()
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-fairplay')

    expect(screen.getByTestId('pvp-fairplay')).toHaveTextContent(/67% overhang/)
    // The pending move is listed with the FP marker.
    expect(screen.getByTestId('pvp-moves')).toHaveTextContent('FP')

    currentView = makeView({}, { stage: 'order', turn: 'A', rev: 'r2' })
    await user.click(screen.getByTestId('pvp-fp-approve'))
    expect(calls('respond_fair_play')[0]).toMatchObject({ action: 'respond_fair_play', gameId: 'g1', decision: 'approve' })

    // Second render: the decline path sends its own decision.
    cleanup()
    invoke.mockClear()
    openSaved(fairPlayView())
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-fairplay')
    await user.click(screen.getByTestId('pvp-fp-decline'))
    expect(calls('respond_fair_play')[0]).toMatchObject({ action: 'respond_fair_play', gameId: 'g1', decision: 'decline' })
  })

  it('shows a localized error and refreshes the board on a stale turn', async () => {
    setWebApp()
    openSaved(makeView({}, { stage: 'order', turn: 'A' }))
    const user = userEvent.setup()
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-order')

    invoke.mockImplementation(async (_fn: unknown, opts: { body: { action: string } }) => {
      if (opts.body.action === 'order') {
        return {
          data: null,
          error: {
            message: 'non-2xx',
            context: {
              clone: () => ({ text: async () => JSON.stringify({ error: 'Turn already changed — refresh the board' }) }),
            },
          },
        }
      }
      return { data: currentView, error: null }
    })

    await user.click(screen.getByTestId('pvp-fig-5'))
    await user.click(screen.getByTestId('pvp-order-yes'))

    expect(await screen.findByTestId('pvp-error'))
      .toHaveTextContent(T('Turn already changed — the board has been refreshed.'))
    await waitFor(() => expect(calls('state').length).toBeGreaterThanOrEqual(1))
  })
})

describe('MiniAppPvp: spectator and finished game', () => {
  it('shows both boards read-only for a spectator', async () => {
    setWebApp()
    openSaved(makeView(
      { role: 'spectator', side: null, spectators: 2 },
      { stage: 'place', turn: 'A', pending: { side: 'A', figureId: 1 } },
    ))
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-game')

    expect(screen.getByTestId('pvp-role')).toHaveTextContent(T('Spectator'))
    const status = screen.getByTestId('pvp-status')
    expect(status).toHaveTextContent(T('Spectator mode — read only'))
    expect(status).toHaveTextContent(T('Turn: {who}', { who: 'Ann' }))
    expect(screen.getByText(T('Spectators: {n}', { n: 2 }))).toBeInTheDocument()
    expect(screen.queryByTestId('pvp-controls')).not.toBeInTheDocument()
    expect(screen.queryByTestId('pvp-order')).not.toBeInTheDocument()
    expect(screen.queryByTestId('pvp-place')).not.toBeInTheDocument()
    expect(screen.queryByTestId('pvp-fairplay')).not.toBeInTheDocument()
    expect(screen.getByTestId('pvp-board-A')).toBeInTheDocument()
    expect(screen.getByTestId('pvp-board-B')).toBeInTheDocument()
  })

  it('shows the finished result, the move log and starts a new game', async () => {
    setWebApp()
    openSaved(makeView({}, {
      status: 'finished',
      stage: 'finished',
      turn: null,
      result: { winner: 'A', reason: 'five_lines' },
      scores: { A: 5, B: 3 },
      moves: [{
        id: 'm1', sequenceNo: 1, side: 'A', requestedBySide: 'B', figureId: 1,
        notation: '01A0', status: 'valid', overhangPct: 0, closedRows: [], createdAt: null,
      }],
      rev: 'r9',
    }))
    const user = userEvent.setup()
    render(<MiniAppPvp />)

    const result = await screen.findByTestId('pvp-result')
    expect(result).toHaveTextContent(T('You win!'))
    expect(result).toHaveTextContent(T('Five lines closed.'))
    expect(result).toHaveTextContent('5 : 3')
    expect(screen.queryByTestId('pvp-controls')).not.toBeInTheDocument()
    expect(screen.getByTestId('pvp-moves')).toHaveTextContent('01A0')

    await user.click(screen.getByTestId('pvp-new'))
    expect(await screen.findByTestId('pvp-lobby')).toBeInTheDocument()
    expect(window.localStorage.getItem('ps_pvp_game')).toBeNull()
  })

  it('highlights the placed figure when hovering a moves-log row', async () => {
    setWebApp()
    openSaved(makeView({}, {
      status: 'active',
      stage: 'order',
      turn: 'A',
      boards: {
        A: { ...emptyBoard(), filled: ['0,0'], pieces: [{ id: 1, cells: [[0, 0]], dotIdx: [0] }] },
        B: emptyBoard(),
      },
      moves: [{
        id: 'm1', sequenceNo: 1, side: 'A', requestedBySide: 'B', figureId: 1,
        notation: '01A0', status: 'valid', overhangPct: 0, closedRows: [], createdAt: null,
      }],
      rev: 'r9',
    }))
    const user = userEvent.setup()
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-moves')
    expect(document.querySelectorAll('[data-testid="piece-highlight"]')).toHaveLength(0)
    await user.hover(screen.getByTestId('pvp-move-1'))
    expect(document.querySelectorAll('[data-testid="piece-highlight"]')).toHaveLength(1)
    await user.unhover(screen.getByTestId('pvp-move-1'))
    expect(document.querySelectorAll('[data-testid="piece-highlight"]')).toHaveLength(0)
  })

  it('shows avatar, nickname, qualification and PvP W/L stats on both score panels', async () => {
    setWebApp()
    openSaved(makeView({
      players: {
        A: { name: 'Ann', telegramId: 1, avatarUrl: 'data:image/png;base64,AAAA', qualification: 'MidLod', wins: 7, losses: 3 },
        B: { name: 'Bob', telegramId: 2, avatarUrl: null, qualification: 'UnderLodar', wins: 2, losses: 8 },
      },
    }))
    render(<MiniAppPvp />)
    await screen.findByTestId('pvp-game')

    const boardA = screen.getByTestId('pvp-board-A')
    const boardB = screen.getByTestId('pvp-board-B')
    expect(boardA).toHaveTextContent('Ann')
    expect(boardA.querySelector('img')).toHaveAttribute('src', 'data:image/png;base64,AAAA')
    expect(screen.getByTestId('identity-qualification-Ann')).toHaveTextContent('ML')
    expect(screen.getByTestId('identity-record-Ann')).toHaveTextContent('W 7')
    expect(screen.getByTestId('identity-record-Ann')).toHaveTextContent('L 3')

    expect(boardB).toHaveTextContent('Bob')
    expect(boardB.querySelector('img')).toBeNull() // fallback silhouette
    expect(screen.getByTestId('identity-qualification-Bob')).toHaveTextContent('UL')
    expect(screen.getByTestId('identity-record-Bob')).toHaveTextContent('W 2')
    expect(screen.getByTestId('identity-record-Bob')).toHaveTextContent('L 8')
  })
})
