// Telegram Mini App PvP screen (`/tg-pvp`).
//
// Opened from the PuzzleStow bot (`web_app` button or ?startapp=CODE link).
// Auth is Telegram.WebApp.initData → `tg-pvp` Edge Function; the server owns the
// board, turn order and fair-play verdicts, and this screen only renders the
// derived state and sends intents (order / place / pass / fair play / join).
// Spectators (joined by the same code after both seats are taken) get the same
// boards with no controls and poll for updates.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { cellKey, computeDeadCells } from './engine/rules'
import { translate, translateEngineText, type Lang } from './lib/i18n'
import {
  downloadPvpReview, forgetPvpGame, loadTelegramWebApp, normalizePvpCode, pvpErrorMessage, pvpInvoke,
  pvpShareLink, pvpShareUrl, readPvpLaunchParams, readStartParamFromInitData, recallPvpGame, rememberPvpGame, resolvePvpLang,
  resultReasonKey, previewPlacement, type PvpView, type PvpWebApp, type Side,
} from './lib/pvp'
import { TELEGRAM_BOT_URL } from './lib/telegramAuth'
import { ContainerGrid, FigurePreview, ScorePanel } from './components/GameBoard'
import { type ScorePanelIdentity } from './lib/playerIdentity'
import { FIGURES } from './lib/figures'
import { C } from './lib/palette'

const mono = "'JetBrains Mono', monospace"
const POLL_MS = 2000

const pageStyle: CSSProperties = {
  minHeight: '100vh',
  background: `radial-gradient(circle at 50% 0%, ${C.graphite2}, ${C.graphite} 65%)`,
  color: C.deck,
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  padding: '12px 12px 40px',
}
const wrapStyle: CSSProperties = { maxWidth: 520, margin: '0 auto' }
const panelStyle: CSSProperties = {
  background: C.graphite2, border: `1px solid ${C.graphite3}`, borderRadius: 12, padding: 12, marginBottom: 10,
}
const primaryBtn: CSSProperties = {
  minHeight: 42, padding: '10px 16px', borderRadius: 10, border: 'none', background: C.cyan,
  color: '#06231f', fontWeight: 700, fontSize: 14, cursor: 'pointer',
}
const secondaryBtn: CSSProperties = {
  minHeight: 42, padding: '10px 14px', borderRadius: 10, border: `1px solid ${C.cyan}55`,
  background: 'transparent', color: C.cyan, fontWeight: 600, fontSize: 14, cursor: 'pointer',
}
const dangerBtn: CSSProperties = {
  minHeight: 42, padding: '10px 14px', borderRadius: 10, border: `1px solid ${C.red}88`,
  background: `${C.red}18`, color: C.red, fontWeight: 600, fontSize: 14, cursor: 'pointer',
}
const hintStyle: CSSProperties = { color: C.steel, fontSize: 12, lineHeight: 1.45, margin: '6px 0 0' }
const sectionTitle: CSSProperties = {
  color: C.steel, fontFamily: mono, fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 6,
}
const chipStyle: CSSProperties = {
  fontFamily: mono, fontSize: 11, color: C.cyan, border: `1px solid ${C.cyan}55`, borderRadius: 999, padding: '4px 10px', whiteSpace: 'nowrap',
}
const errorStyle: CSSProperties = { color: C.red, fontSize: 13, lineHeight: 1.45, margin: '8px 0 0' }

function figureLabel(id: number): string {
  return FIGURES.find((f) => f.id === id)?.label ?? String(id).padStart(2, '0')
}

export function MiniAppPvp() {
  const [lang, setLang] = useState<Lang>('EN')
  const [app, setApp] = useState<PvpWebApp | null>(null)
  const [initData, setInitData] = useState('')
  const [booting, setBooting] = useState(true)
  const [view, setView] = useState<PvpView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [codeInput, setCodeInput] = useState('')
  // Local selections carry the server revision they were made for: a new
  // revision (poll or own action) invalidates them without an effect.
  const rev = view?.state.rev ?? ''
  const [orderSel, setOrderSel] = useState<{ rev: string; id: number | null }>({ rev: '', id: null })
  const [clickSel, setClickSel] = useState<{ rev: string; points: { r: number; c: number }[] }>({ rev: '', points: [] })
  // Hover preview of the SECOND click of a two-point placement: desktop Telegram
  // (laptop/mouse) has no touch tap to reveal the figure, so outline where the hovered
  // cell would land before the player commits. Rev-keyed like the other selections.
  const [hoverSel, setHoverSel] = useState<{ rev: string; r: number; c: number } | null>(null)
  // Hovering a row in the moves log highlights that figure's footprint in its container.
  const [hoverLogSeq, setHoverLogSeq] = useState<number | null>(null)
  const [passSel, setPassSel] = useState<{ rev: string; confirm: boolean }>({ rev: '', confirm: false })
  const orderPick = orderSel.rev === rev ? orderSel.id : null
  const clickPoints = useMemo(() => (clickSel.rev === rev ? clickSel.points : []), [clickSel, rev])
  const hoverCell = useMemo(
    () => (hoverSel?.rev === rev ? { r: hoverSel.r, c: hoverSel.c } : null),
    [hoverSel, rev],
  )
  const confirmPass = passSel.rev === rev && passSel.confirm
  const [copied, setCopied] = useState(false)
  const [cellSize, setCellSize] = useState(20)
  const busyRef = useRef(false)

  const tr = useCallback(
    (key: string, params?: Record<string, string | number>) => translate(lang, key, params),
    [lang],
  )

  // Board cell size follows the viewport (15 columns + row-label gutter must fit).
  useEffect(() => {
    const measure = () => {
      const width = typeof window === 'undefined' ? 400 : window.innerWidth
      setCellSize(Math.max(14, Math.min(22, Math.floor((width - 68) / 15))))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  // Boot: load Telegram WebApp, validate presence of initData, join by startapp
  // code or restore the last game of this device.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const webApp = await loadTelegramWebApp()
      if (cancelled) return
      const data = webApp?.initData ?? ''
      setApp(webApp)
      if (!webApp || !data) {
        setBooting(false)
        return
      }
      setInitData(data)
      webApp.ready?.()
      webApp.expand?.()
      webApp.setHeaderColor?.(C.graphite)
      webApp.setBackgroundColor?.(C.graphite)
      // Bot's explicit /lang choice travels on the web_app URL; Telegram's
      // language_code is only the fallback when the Mini App was opened directly.
      const launch = readPvpLaunchParams()
      const lang = launch.lang ?? resolvePvpLang(webApp.initDataUnsafe?.user?.language_code)
      setLang(lang)
      const startCode = normalizePvpCode(
        webApp.initDataUnsafe?.start_param || readStartParamFromInitData(data) || launch.code,
      )
      try {
        if (startCode) {
          const res = await pvpInvoke<PvpView>(data, { action: 'join', code: startCode })
          if (cancelled) return
          rememberPvpGame(res.state.gameId)
          setView(res)
        } else {
          const saved = recallPvpGame()
          if (saved) {
            try {
              const res = await pvpInvoke<PvpView>(data, { action: 'state', gameId: saved })
              if (cancelled) return
              setView(res)
            } catch {
              forgetPvpGame()
            }
          }
        }
      } catch (e) {
        if (!cancelled) setError(pvpErrorMessage(lang, e))
      }
      if (!cancelled) setBooting(false)
    })()
    return () => { cancelled = true }
  }, [])

  // Poll the server while a game is open and not finished.
  const gameId = view?.state.gameId ?? ''
  const status = view?.state.status ?? ''
  useEffect(() => {
    if (!initData || !gameId || status === 'finished') return
    let stopped = false
    const tick = async () => {
      if (stopped || busyRef.current) return
      try {
        const res = await pvpInvoke<PvpView>(initData, { action: 'state', gameId })
        if (stopped) return
        setView((prev) => (
          prev && prev.state.rev === res.state.rev && prev.spectators === res.spectators && prev.state.status === res.state.status
            ? prev
            : res
        ))
      } catch (e) {
        if (stopped) return
        if (/not found/i.test(e instanceof Error ? e.message : '')) {
          forgetPvpGame()
          setView(null)
        }
      }
    }
    const timer = window.setInterval(() => { void tick() }, POLL_MS)
    return () => { stopped = true; window.clearInterval(timer) }
  }, [initData, gameId, status])

  // New server revision → local selections above fall back to empty via `rev`.
  const act = useCallback(async (payload: Record<string, unknown>) => {
    if (!initData || busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      const res = await pvpInvoke<PvpView>(initData, payload)
      rememberPvpGame(res.state.gameId)
      setView(res)
    } catch (e) {
      setError(pvpErrorMessage(lang, e))
      // A stale turn: pull the fresh state so the board catches up immediately.
      if (e instanceof Error && /Turn already changed/i.test(e.message) && gameId) {
        void pvpInvoke<PvpView>(initData, { action: 'state', gameId }).then(setView).catch(() => undefined)
      }
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [initData, lang, gameId])

  const state = view?.state ?? null
  const mySide: Side | null = view?.role === 'player' ? view.side : null
  const placingFig = state?.stage === 'place' && state.pending && state.pending.side === mySide
    ? FIGURES.find((f) => f.id === state.pending!.figureId) ?? null
    : null
  const pointsNeeded = placingFig ? (placingFig.dots.length >= 2 ? 2 : 1) : 0
  const myFilled = useMemo(
    () => new Set(mySide && state ? state.boards[mySide].filled : []),
    [mySide, state],
  )
  const preview = useMemo(
    () => (placingFig && state ? previewPlacement(placingFig, clickPoints, myFilled, state.rows) : null),
    [placingFig, clickPoints, myFilled, state],
  )
  // Strict dot-order canon: point1 = first click, figure rotates around it so dot2
  // meets the hovered cell. Same checkPlacement verdict colors the ghost (red = illegal).
  const hoverPreview = useMemo(() => {
    if (!placingFig || !state || !hoverCell || pointsNeeded !== 2 || clickPoints.length !== 1) return null
    const p1 = clickPoints[0]
    if (p1.r === hoverCell.r && p1.c === hoverCell.c) return null
    return previewPlacement(placingFig, [p1, hoverCell], myFilled, state.rows)
  }, [placingFig, state, hoverCell, pointsNeeded, clickPoints, myFilled])
  const displayGhost = preview?.ghostCells ? preview : hoverPreview

  const sideName = useCallback((side: Side | null): string => {
    if (!view || !side) return '—'
    if (view.role === 'player') return view.side === side ? tr('You') : tr('Opponent')
    return view.players[side]?.name ?? (side === 'A' ? 'Player A' : 'Player B')
  }, [view, tr])

  const handleBoardClick = useCallback((r: number, c: number) => {
    if (!placingFig) return
    setPassSel({ rev, confirm: false })
    setClickSel((prev) => {
      const base = prev.rev === rev ? prev.points : []
      return { rev, points: base.length >= pointsNeeded ? [{ r, c }] : [...base, { r, c }] }
    })
  }, [placingFig, pointsNeeded, rev])

  const submitPlace = useCallback(() => {
    if (!preview || !state || busy) return
    if (!preview.valid && !preview.needsFairPlay) return
    void act({ action: 'place', gameId: state.gameId, notation: preview.notation })
  }, [preview, state, busy, act])

  const joinByCode = useCallback((raw: string) => {
    const code = normalizePvpCode(raw)
    if (!code) {
      setError(tr('Enter a valid game code.'))
      return
    }
    setError(null)
    void act({ action: 'join', code })
  }, [act, tr])

  const copyCode = useCallback(async () => {
    if (!state) return
    try {
      await navigator.clipboard.writeText(state.code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // clipboard blocked — the code stays visible on screen
    }
  }, [state])

  const downloadReview = useCallback(async () => {
    if (!state || !initData || busy) return
    setError(null)
    try {
      await downloadPvpReview(initData, state.gameId, state.code)
    } catch (e) {
      setError(pvpErrorMessage(lang, e))
    }
  }, [state, initData, busy, lang])

  const inviteFriend = useCallback(() => {
    if (!state) return
    const text = tr('Invite to PuzzleStow PvP — code {code}', { code: state.code })
    const share = pvpShareUrl(state.code, text)
    if (app?.openTelegramLink) app.openTelegramLink(share)
    else if (typeof window !== 'undefined') window.open(share, '_blank', 'noopener')
  }, [state, app, tr])

  const newGame = useCallback(() => {
    forgetPvpGame()
    setView(null)
    setError(null)
    setClickSel({ rev: '', points: [] })
    setOrderSel({ rev: '', id: null })
    setPassSel({ rev: '', confirm: false })
  }, [])

  if (booting) {
    return (
      <div style={pageStyle}>
        <div style={{ ...wrapStyle, textAlign: 'center', paddingTop: 80, color: C.steel }}>{tr('Loading…')}</div>
      </div>
    )
  }

  if (!initData) {
    return (
      <div style={pageStyle}>
        <div style={{ ...wrapStyle, ...panelStyle, marginTop: 60, textAlign: 'center' }} data-testid="pvp-no-telegram">
          <p style={{ color: C.cyan, fontFamily: mono, fontSize: 11, letterSpacing: '0.14em', margin: '0 0 10px' }}>PUZZLESTOW · PVP</p>
          <h1 style={{ fontSize: 18, margin: '0 0 8px' }}>{tr('Telegram PvP')}</h1>
          <p style={{ ...hintStyle, fontSize: 14, marginBottom: 18 }}>{tr('Open this page from the PuzzleStow bot in Telegram to play PvP.')}</p>
          <a href={TELEGRAM_BOT_URL} target="_blank" rel="noreferrer" style={{ ...primaryBtn, display: 'inline-block', textDecoration: 'none' }}>
            {tr('Open the bot')}
          </a>
        </div>
      </div>
    )
  }

  // ── Lobby (no game open) ───────────────────────────────────────────────────
  if (!view || !state) {
    return (
      <div style={pageStyle}>
        <div style={wrapStyle} data-testid="pvp-lobby">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <span style={{ color: C.cyan, fontFamily: mono, fontSize: 11, letterSpacing: '0.14em' }}>PUZZLESTOW</span>
            <span style={chipStyle}>{tr('Telegram PvP')}</span>
          </div>
          {error && <div data-testid="pvp-error" style={{ ...panelStyle, borderColor: `${C.red}88`, color: C.red }}>{error}</div>}
          <div style={panelStyle}>
            <h1 style={{ fontSize: 20, margin: '0 0 6px' }}>{tr('Create PvP game')}</h1>
            <p style={{ ...hintStyle, marginBottom: 12 }}>{tr('Share the code or the link with your opponent. Spectators can enter the same code and watch.')}</p>
            <button data-testid="pvp-create" disabled={busy} onClick={() => void act({ action: 'create' })} style={{ ...primaryBtn, width: '100%' }}>
              {tr('Create PvP game')}
            </button>
          </div>
          <div style={{ textAlign: 'center', color: C.steelDim, fontSize: 12, margin: '4px 0 10px' }}>—</div>
          <form
            style={panelStyle}
            onSubmit={(e) => { e.preventDefault(); joinByCode(codeInput) }}
          >
            <h2 style={{ fontSize: 16, margin: '0 0 10px' }}>{tr('Join by code')}</h2>
            <input
              data-testid="pvp-code-input"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
              placeholder={tr('Enter the game code')}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              style={{
                width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10,
                border: `1px solid ${C.graphite3}`, background: C.graphite, color: C.deck,
                fontFamily: mono, fontSize: 18, letterSpacing: '0.16em', textTransform: 'uppercase', marginBottom: 10,
              }}
            />
            <button data-testid="pvp-join" type="submit" disabled={busy} style={{ ...secondaryBtn, width: '100%' }}>
              {tr('Join')}
            </button>
          </form>
        </div>
      </div>
    )
  }

  // ── Game screen ────────────────────────────────────────────────────────────
  const statusText = (() => {
    if (state.status === 'finished' && state.result) {
      const reason = resultReasonKey(state.result.reason)
      const head = state.result.winner === 'draw'
        ? tr('Draw.')
        : view.role === 'player'
          ? (state.result.winner === view.side ? tr('You win!') : tr('You lose.'))
          : tr('{who} wins.', { who: sideName(state.result.winner) })
      return reason ? `${head} ${tr(reason)}` : head
    }
    if (state.status === 'waiting') return tr('Waiting for the game to start…')
    if (view.role === 'spectator') {
      let detail = ''
      if (state.stage === 'place' && state.pending) detail = ` · ${figureLabel(state.pending.figureId)}`
      if (state.stage === 'fair_play' && state.pending) detail = ` · fair play ${figureLabel(state.pending.figureId)}`
      return `${tr('Spectator mode — read only')} · ${tr('Turn: {who}', { who: sideName(state.turn) })}${detail}`
    }
    if (state.stage === 'fair_play' && state.pending) {
      if (state.pending.fairPlay?.judge === view.side) {
        return tr('Fair play: opponent asks to approve {fig} ({pct}% overhang).', {
          fig: figureLabel(state.pending.figureId), pct: state.pending.fairPlay.overhangPct,
        })
      }
      return tr("Waiting for the opponent's fair-play decision…")
    }
    if (state.stage === 'place' && state.pending) {
      return state.pending.side === view.side
        ? tr('Your turn: place {fig} in your container.', { fig: figureLabel(state.pending.figureId) })
        : tr("Opponent's turn.")
    }
    if (state.stage === 'order') {
      return state.turn === view.side
        ? tr('Your turn: request a figure for the opponent.')
        : tr("Opponent's turn.")
    }
    return ''
  })()

  // Derive the figure to highlight from the hovered moves-log row. Each figure id is
  // unique per side, so matching it against the board's placed pieces gives the exact
  // footprint + reference dots (log rows for rejected / pending-fair-play moves have no piece).
  let hoverLogPiece: { side: Side; cells: typeof state.boards[Side]['pieces'][number]['cells']; dotIdx: number[] } | null = null
  if (hoverLogSeq != null) {
    const move = state.moves.find((m) => m.sequenceNo === hoverLogSeq)
    if (move) {
      const piece = state.boards[move.side].pieces.find((p) => p.id === move.figureId)
      if (piece) hoverLogPiece = { side: move.side, cells: piece.cells, dotIdx: piece.dotIdx }
    }
  }

  const renderBoard = (side: Side) => {
    const board = state.boards[side]
    const filled = new Set(board.filled)
    const dead = computeDeadCells(filled, state.rows)
    const isMine = view.role === 'player' && view.side === side
    const interactive = isMine && state.stage === 'place' && state.pending?.side === side && !busy && Boolean(placingFig)
    const pendingFairPlay = state.stage === 'fair_play' && state.pending?.side === side ? state.pending.fairPlay : undefined
    const highlight = new Map<string, string>()
    const marks: { r: number; c: number }[] = []
    if (pendingFairPlay) {
      for (const [r, c] of pendingFairPlay.cells) highlight.set(cellKey(r, c), `${C.red}40`)
      const fig = FIGURES.find((f) => f.id === state.pending!.figureId)
      if (fig) {
        for (const idx of fig.dots) {
          const cell = pendingFairPlay.cells[idx]
          if (cell) marks.push({ r: cell[0], c: cell[1] })
        }
      }
    }
    const title = view.role === 'player'
      ? (isMine ? tr('Your container') : tr("Opponent's container"))
      : `${sideName(side)} · ${side}`
    const other: Side = side === 'A' ? 'B' : 'A'
    const scoreColor = view.role === 'player' ? (isMine ? C.cyan : C.green) : (side === 'A' ? C.cyan : C.green)
    const player = view.players[side]
    const identity: ScorePanelIdentity | undefined = player
      ? {
          name: player.name,
          avatarUrl: player.avatarUrl ?? null,
          qualification: player.qualification ?? null,
          wins: player.wins ?? 0,
          losses: player.losses ?? 0,
        }
      : undefined
    return (
      <div key={side} data-testid={`pvp-board-${side}`} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <div style={sectionTitle}>{title}</div>
          <ContainerGrid
            filledCells={filled}
            closedRows={new Set(board.closedRows)}
            closedCols={new Set(board.closedCols)}
            deadCells={dead}
            cellSize={cellSize}
            rows={state.rows}
            pieces={board.pieces}
            highlightCells={highlight}
            highlightPiece={hoverLogPiece?.side === side ? { cells: hoverLogPiece.cells, dotIdx: hoverLogPiece.dotIdx } : undefined}
            ghostCells={interactive && displayGhost?.ghostCells ? displayGhost.ghostCells : undefined}
            ghostValid={interactive && displayGhost ? displayGhost.valid : true}
            markCells={interactive && clickPoints.length > 0 ? clickPoints.slice(0, pointsNeeded) : (marks.length ? marks : undefined)}
            onCellClick={interactive ? handleBoardClick : undefined}
            onCellHover={interactive ? (r, c) => setHoverSel({ rev, r, c }) : undefined}
            onCellLeave={interactive ? () => setHoverSel(null) : undefined}
          />
        </div>
        <ScorePanel
          myClosed={state.scores[side]}
          oppClosed={state.scores[other]}
          breakdown={`${board.closedRows.length}+${board.closedCols.length}`}
          color={scoreColor}
          identity={identity}
          compactIdentity
        />
      </div>
    )
  }

  // Opponent's container on top, the player's own at the bottom; spectators see A then B.
  const boardOrder: Side[] = view.role === 'player' && view.side === 'A' ? ['B', 'A'] : ['A', 'B']

  return (
    <div style={pageStyle}>
      <div style={wrapStyle} data-testid="pvp-game">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
          <span style={{ color: C.cyan, fontFamily: mono, fontSize: 11, letterSpacing: '0.14em' }}>PUZZLESTOW · PVP</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {view.spectators > 0 && <span style={{ ...chipStyle, color: C.steel, borderColor: `${C.steel}44` }}>{tr('Spectators: {n}', { n: view.spectators })}</span>}
            <span data-testid="pvp-role" style={chipStyle}>
              {view.role === 'spectator' ? tr('Spectator') : `${tr('Game code')}: ${state.code}`}
            </span>
          </span>
        </div>

        {error && <div data-testid="pvp-error" style={{ ...panelStyle, borderColor: `${C.red}88`, color: C.red }}>{error}</div>}

        {state.status === 'waiting' ? (
          <div style={panelStyle} data-testid="pvp-waiting">
            <div style={{ fontWeight: 600, marginBottom: 8 }}>{tr('Waiting for the second player…')}</div>
            <div data-testid="pvp-code" style={{ fontFamily: mono, fontSize: 34, fontWeight: 700, letterSpacing: '0.22em', color: C.cyan, textAlign: 'center', margin: '10px 0 14px' }}>
              {state.code}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button data-testid="pvp-invite" style={{ ...primaryBtn, flex: 1 }} onClick={inviteFriend}>{tr('Invite a friend')}</button>
              <button data-testid="pvp-copy" style={secondaryBtn} onClick={() => void copyCode()}>{copied ? tr('Copied') : tr('Copy code')}</button>
            </div>
            <p style={hintStyle}>{tr('Share the code or the link with your opponent. Spectators can enter the same code and watch.')}</p>
            <p style={{ ...hintStyle, fontFamily: mono, color: C.steelDim, overflowWrap: 'anywhere' }}>{pvpShareLink(state.code)}</p>
            <button data-testid="pvp-new-waiting" style={{ ...secondaryBtn, width: '100%', marginTop: 10 }} onClick={newGame}>
              {tr('New PvP game')}
            </button>
          </div>
        ) : (
          <>
            <div style={{ ...panelStyle, padding: '8px 12px', color: state.status === 'finished' ? C.deck : C.cyan, fontSize: 13, fontWeight: 600 }} data-testid="pvp-status">
              {statusText}
            </div>

            {boardOrder.map((side) => renderBoard(side))}

            {state.status === 'finished' && state.result && (
              <div style={panelStyle} data-testid="pvp-result">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 17, fontWeight: 700 }}>
                      {state.result.winner === 'draw'
                        ? tr('Draw.')
                        : view.role === 'player'
                          ? (state.result.winner === view.side ? tr('You win!') : tr('You lose.'))
                          : tr('{who} wins.', { who: sideName(state.result.winner) })}
                    </div>
                    {resultReasonKey(state.result.reason) && <div style={hintStyle}>{tr(resultReasonKey(state.result.reason))}</div>}
                  </div>
                  <div style={{ fontFamily: mono, fontSize: 20, fontWeight: 700, color: C.cyan }}>{state.scores.A} : {state.scores.B}</div>
                </div>
                <button data-testid="pvp-new" style={{ ...primaryBtn, width: '100%', marginTop: 12 }} onClick={newGame}>{tr('New PvP game')}</button>
              </div>
            )}

            {view.role === 'player' && state.status === 'active' && (
              <div style={panelStyle} data-testid="pvp-controls">
                {state.stage === 'order' && state.turn === view.side && (
                  <div data-testid="pvp-order">
                    <div style={sectionTitle}>{tr('Available figures of the opponent')}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
                      {FIGURES.map((f) => {
                        const oppSide: Side = view.side === 'A' ? 'B' : 'A'
                        const available = state.available[oppSide].includes(f.id)
                        const blocked = state.lastGivenFigureId === f.id
                        const disabled = !available || blocked || busy
                        const label = String(f.id).padStart(2, '0')
                        return (
                          <button
                            key={f.id}
                            data-testid={`pvp-fig-${f.id}`}
                            disabled={disabled}
                            title={blocked ? tr('This figure cannot be requested back immediately.') : `${label} — ${f.name}`}
                            onClick={() => { setOrderSel({ rev, id: f.id }); setError(null) }}
                            style={{
                              minHeight: 62, borderRadius: 8, border: `1px solid ${orderPick === f.id ? C.cyan : `${C.cyan}33`}`,
                              background: orderPick === f.id ? `${C.cyan}22` : 'transparent', color: C.deck,
                              fontFamily: mono, fontSize: 12, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.32 : 1,
                              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, padding: '4px 2px',
                            }}
                          >
                            <FigurePreview
                              cells={f.cells}
                              cardSize={40}
                              cellPx={8}
                              color={orderPick === f.id ? C.cyan : `${C.cyan}CC`}
                              dots={f.dots}
                              showNumber={false}
                            />
                            <span>{label}</span>
                          </button>
                        )
                      })}
                    </div>
                    {state.lastGivenFigureId != null && (
                      <p style={hintStyle}>{tr('This figure cannot be requested back immediately.')} ({figureLabel(state.lastGivenFigureId)})</p>
                    )}
                    {orderPick != null && (
                      <div data-testid="pvp-order-confirm" style={{ marginTop: 10, padding: 10, borderRadius: 10, border: `1px solid ${C.cyan}55`, background: `${C.cyan}10` }}>
                        <div style={{ fontSize: 14, marginBottom: 8 }}>{tr('Request {fig} for the opponent?', { fig: figureLabel(orderPick) })}</div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            data-testid="pvp-order-yes"
                            disabled={busy}
                            style={primaryBtn}
                            onClick={() => { const id = orderPick; setOrderSel({ rev, id: null }); void act({ action: 'order', gameId: state.gameId, figureId: id }) }}
                          >
                            {tr('Request')}
                          </button>
                          <button style={secondaryBtn} onClick={() => setOrderSel({ rev, id: null })}>{tr('Cancel')}</button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {state.stage === 'place' && state.pending?.side === view.side && placingFig && (
                  <div data-testid="pvp-place">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <FigurePreview
                        cells={placingFig.cells}
                        cardSize={62}
                        color={C.cyan}
                        dots={placingFig.dots}
                        number={String(placingFig.id).padStart(2, '0')}
                      />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{figureLabel(placingFig.id)}</div>
                        <div style={hintStyle}>
                          {pointsNeeded === 2
                            ? tr('Tap the first reference dot of {fig} on your container, then the second.', { fig: figureLabel(placingFig.id) })
                            : tr('Tap the reference dot of {fig} on your container.', { fig: figureLabel(placingFig.id) })}
                        </div>
                      </div>
                    </div>
                    {preview?.reason && !preview.needsFairPlay && (
                      <p data-testid="pvp-place-reason" style={errorStyle}>{translateEngineText(lang, preview.reason)}</p>
                    )}
                    {preview?.needsFairPlay && (
                      <p data-testid="pvp-fairplay-note" style={{ ...errorStyle, color: C.red }}>
                        {tr('Fair play: {pct}% overhang. The opponent must approve.', { pct: preview.overhangPct })}
                      </p>
                    )}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                      {preview?.needsFairPlay ? (
                        <button data-testid="pvp-place-submit" disabled={busy} style={primaryBtn} onClick={submitPlace}>
                          {tr('Ask for fair play')}
                        </button>
                      ) : (
                        <button
                          data-testid="pvp-place-submit"
                          disabled={busy || !preview?.valid}
                          style={{ ...primaryBtn, opacity: busy || !preview?.valid ? 0.4 : 1 }}
                          onClick={submitPlace}
                        >
                          {tr('Place {fig}', { fig: figureLabel(placingFig.id) })}
                        </button>
                      )}
                      {clickPoints.length > 0 && (
                        <button style={secondaryBtn} onClick={() => setClickSel({ rev, points: [] })}>{tr('Reset points')}</button>
                      )}
                      {!confirmPass ? (
                        <button data-testid="pvp-pass" disabled={busy} style={dangerBtn} onClick={() => setPassSel({ rev, confirm: true })}>
                          {tr('Pass (cannot place)')}
                        </button>
                      ) : (
                        <>
                          <button
                            data-testid="pvp-pass-yes"
                            disabled={busy}
                            style={dangerBtn}
                            onClick={() => { setPassSel({ rev, confirm: false }); void act({ action: 'pass', gameId: state.gameId }) }}
                          >
                            {tr('Yes, pass')}
                          </button>
                          <button style={secondaryBtn} onClick={() => setPassSel({ rev, confirm: false })}>{tr('Cancel')}</button>
                        </>
                      )}
                    </div>
                    {confirmPass && <p style={errorStyle}>{tr('Confirm pass?')}</p>}
                  </div>
                )}

                {state.stage === 'fair_play' && state.pending?.fairPlay && state.pending.fairPlay.judge === view.side && (
                  <div data-testid="pvp-fairplay">
                    <div style={{ fontWeight: 700, color: C.red, fontSize: 14 }}>
                      {tr('Fair play: opponent asks to approve {fig} ({pct}% overhang).', {
                        fig: figureLabel(state.pending.figureId), pct: state.pending.fairPlay.overhangPct,
                      })}
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                      <button
                        data-testid="pvp-fp-approve"
                        disabled={busy}
                        style={primaryBtn}
                        onClick={() => void act({ action: 'respond_fair_play', gameId: state.gameId, decision: 'approve' })}
                      >
                        {tr('Approve')}
                      </button>
                      <button
                        data-testid="pvp-fp-decline"
                        disabled={busy}
                        style={dangerBtn}
                        onClick={() => void act({ action: 'respond_fair_play', gameId: state.gameId, decision: 'decline' })}
                      >
                        {tr('Decline')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {state.moves.length > 0 && (
              <div style={panelStyle} data-testid="pvp-moves">
                <div style={sectionTitle}>{tr('Moves')}</div>
                <div style={{ maxHeight: 138, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {[...state.moves].reverse().map((m) => (
                    <div key={m.sequenceNo} data-testid={`pvp-move-${m.sequenceNo}`}
                      onMouseEnter={() => setHoverLogSeq(m.sequenceNo)}
                      onMouseLeave={() => setHoverLogSeq(null)}
                      style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, borderRadius: 4, padding: '1px 4px', cursor: 'default', background: hoverLogSeq === m.sequenceNo ? `${C.cyan}18` : 'transparent' }}>
                      <span style={{ color: C.steelDim, fontFamily: mono, width: 28 }}>#{m.sequenceNo}</span>
                      <span style={{ color: C.steel, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {sideName(m.side)} · {figureLabel(m.figureId)}
                      </span>
                      <span style={{ fontFamily: mono, color: C.cyan }}>{m.notation}</span>
                      <span style={{ color: m.status === 'rejected' || m.status === 'pending_fair_play' ? C.red : C.steelDim, fontFamily: mono, width: 44, textAlign: 'right' }}>
                        {m.status === 'pending_fair_play' ? 'FP' : m.status === 'sealed_exit_loss' ? '44d' : m.status === 'rejected' ? '✕' : `${m.overhangPct}%`}
                      </span>
                    </div>
                  ))}
                </div>
                <button
                  data-testid="pvp-download-review"
                  disabled={busy}
                  style={{ ...secondaryBtn, width: '100%', marginTop: 10 }}
                  onClick={() => void downloadReview()}
                >
                  {tr('Download game record')}
                </button>
                <p style={hintStyle}>{tr('Open the file on the site: Practice → «Load game for review…» to replay, continue or replace moves.')}</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
