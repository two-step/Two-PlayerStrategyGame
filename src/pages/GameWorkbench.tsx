import { type Side, type Cell, type MoveResult, type ReviewMove, type MatchRecord, reviewFrameState, createMatch, type MoveTiming, appendMove, verify as verifyMatch, pieceFromMove, saveJsonToFile, loadJsonFromFile, parse as parseMatch, replay as replayMatch, loadTextFromFile, preparePracticeRecords, parseReviewGameText, buildReviewTimeline, reviewCanContinue, truncateRecord } from '../lib/matchlog'
import { type Figure, type Cells, FIGURES } from '../lib/figures'
import { useLang } from '../lib/I18nContext'
import { C } from '../lib/palette'
import { useMemo, type CSSProperties, type PointerEvent as ReactPointerEvent, useState, useRef, useEffect } from 'react'
import { computeDeadCells, closedRows, closedCols, formatNotation, computePlacementFromDots, computePlacementFromAnchor, checkPlacement, cellKey, parseNotation, enumeratePlacements, rowToLetter, hasReturnPath, canPlaceAnywhere } from '../engine/rules'
import { ScorePanel, ContainerGrid, LoadLine, FigureBankPanel, FigurePreview, FirstDotHint } from '../components/GameBoard'
import { type Difficulty, createOpponentEngine } from '../engine/opponentEngine'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { getOrientations } from '../lib/figureGeometry'
import { translateEngineText } from '../lib/i18n'
import { TIERS } from '../lib/tiers'
import { pointerToBoardCell, type BoardCell } from '../lib/boardLayout'
import { placementFromDragAnchor } from '../lib/dragPlacement'
import { buildPlayerIdentity, type ScorePanelIdentity } from '../lib/playerIdentity'
import { pvpRecordFromGames, type PvpOutcomeRow } from '../lib/pvpStats'
import { supabase, type PuzzleStowProfile } from '../lib/supabaseClient'

// TO_DO 50: shipped with the Dev/Test build, so the built-in engine opponent has a
// recognizable face in the score panel instead of an anonymous silhouette.
const BOT_AVATAR_URL = '/bot-avatar.jpg'

// Structured placement record for the /devtest page's log + PDF export (Sergey, 2026-09-08).
interface LogMoveRecord {
  player: 'You' | 'Opponent'
  date: string
  time: string
  spentLabel: string
  figureLabel: string
  notation: string
  closed: string[]
  youScore: number
  oppScore: number
}

// Task #43: a placement is held here until that side sends its next request — that
// completes the qualification timing window (request → placement → next request).
// One canonical MatchRecord is kept per container, so `side` stays the actor and
// each side's independent 27-figure pool keeps its own uniqueness rule.
interface PendingMatchMove {
  side: Side
  fig: Figure
  cells: Cells
  dots: Cell[]
  requestedAt: number
  answeredAt: number
  result: MoveResult
}

// «Разборы» (Reviews): a saved game opened read-only in the workbench — one combined
// timeline across both containers, a frame cursor, and the source records kept intact
// so "continue from this move" can fork them.
interface ReviewSession {
  timeline: ReviewMove[]
  index: number
  self: MatchRecord
  opp: MatchRecord
  fileName: string
}

// ── Dev/Test Environment Page — TO_DO.docx items 6-8 (2026-09-06) ─────────────
// Not a public game mode: a harness for exercising the rules/opponent engine
// (src/engine/rules.ts, src/engine/opponentEngine.ts) while a real backend
// doesn't exist yet. See those files for what's approximated and why.

// Log formatting helpers (Sergey, 2026-09-08: log entries should read "[дата] [время
// загрузки] [время потраченное на загрузку] [расположение фигуры в формате PuzzleStow]",
// bookended by a game-start entry carrying just the date/start time and a game-end entry
// carrying the date/end time + final score). Plain functions, no locale dependency, so the
// log format doesn't shift with the browser's regional settings.
function pad2(n: number): string { return n.toString().padStart(2, '0') }

function logDate(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function logTime(ts: number): string {
  const d = new Date(ts)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

function logDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`
  const totalSec = ms / 1000
  if (totalSec < 60) return `${totalSec.toFixed(1)}s`
  const totalSecInt = Math.round(totalSec)
  return `${Math.floor(totalSecInt / 60)}m ${pad2(totalSecInt % 60)}s`
}

// TO_DO 43: compact per-player timer chip — sits in its container's row right after
// that container's ScorePanel, so score and clock read in one glance (Sergey,
// 2026-11-20: the full-width top banner pushed both containers below the fold).
// "THIS LOAD" = the currently open load window (request received → own request sent),
// "TOTAL TIME" = the sum of all closed windows, restarted by resetGame. Preconditions:
// caller passes live `now` (the shared 1s tick re-renders DevTestPage) so running
// windows advance; presentation-only, all window bookkeeping lives in DevTestPage.
function TimerStrip({
  color, startedAt, totalMs, now, runningHint,
}: {
  color: string
  startedAt: number | null
  totalMs: number
  now: number
  runningHint: string
}) {
  const running = startedAt != null
  const currentMs = startedAt != null ? Math.max(0, now - startedAt) : 0
  const { t } = useLang()
  return (
    <div title={running ? runningHint : t('waiting for a load request…')}
      style={{ border: `1px solid ${color}35`, background: `${color}10`, minWidth: 104 }}
      className="p-2 flex flex-col items-center justify-center gap-1 shrink-0 self-start">
      <span style={{ color: running ? color : C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 9, letterSpacing: '0.05em' }}>{t('THIS LOAD')}</span>
      <span style={{ color: running ? color : C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 19, fontWeight: 700, lineHeight: 1 }}>
        {running ? logDuration(currentMs) : '—'}
      </span>
      <span style={{ color, fontFamily: "'JetBrains Mono',monospace", fontSize: 9 }}>{t('TOTAL TIME')} {totalMs + currentMs > 0 ? logDuration(totalMs + currentMs) : '0.0s'}</span>
    </div>
  )
}

// «Разборы» (Reviews): read-only replay of a saved game inside the workbench. Both
// containers are rebuilt from the canonical records up to the chosen move; nothing
// here touches the live game — "continue from this move" is the only exit that does.
function ReviewView({
  session, onIndex, onClose, onContinue, canContinue, continueHint, youIdentity, opponentIdentity,
}: {
  session: ReviewSession
  onIndex: (index: number) => void
  onClose: () => void
  onContinue: () => void
  canContinue: boolean
  continueHint: string | null
  youIdentity?: ScorePanelIdentity
  opponentIdentity?: ScorePanelIdentity
}) {
  const { t } = useLang()
  const ROWS = 11
  const { timeline, index } = session
  // Hovering a row in the moves log highlights that figure in its container.
  const [hoverMoveIndex, setHoverMoveIndex] = useState<number | null>(null)
  const hoveredMove = hoverMoveIndex === null ? null : timeline.find((m) => m.index === hoverMoveIndex) ?? null
  const state = useMemo(() => reviewFrameState(timeline, index), [timeline, index])
  const deadYou = useMemo(() => computeDeadCells(state.filledYou, ROWS), [state.filledYou])
  const deadOpp = useMemo(() => computeDeadCells(state.filledOpp, ROWS), [state.filledOpp])
  const closedYouRows = closedRows(state.filledYou, ROWS, deadYou)
  const closedOppRows = closedRows(state.filledOpp, ROWS, deadOpp)
  const closedYouCols = closedCols(state.filledYou, ROWS, deadYou)
  const closedOppCols = closedCols(state.filledOpp, ROWS, deadOpp)
  const youScore = closedYouRows.size + closedYouCols.size
  const oppScore = closedOppRows.size + closedOppCols.size
  const piecesYou: { id: number; cells: Cells; dotIdx: number[] }[] = state.piecesYou.map((p) => ({ id: p.id, cells: p.cells, dotIdx: p.dotIdx }))
  const piecesOpp: { id: number; cells: Cells; dotIdx: number[] }[] = state.piecesOpp.map((p) => ({ id: p.id, cells: p.cells, dotIdx: p.dotIdx }))
  const nextText = index === 0
    ? t('Start of the game.')
    : state.requester === 'you'
      ? t('Next: you request a figure for the opponent.')
      : t('Next: the opponent requests a figure for you.')
  const navStyle = (disabled: boolean): CSSProperties => ({
    color: disabled ? C.steelDim : C.steel, border: `1px solid ${C.steelDim}50`, background: 'transparent',
    fontSize: 11, padding: '4px 10px', opacity: disabled ? 0.4 : 1,
  })

  return (
    <div className="max-w-7xl mx-auto px-4 py-3 flex flex-col gap-3" data-testid="review-view">
      <div style={{ border: `1px solid ${C.cyan}40`, background: C.graphite2 }} className="p-3 flex flex-col gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <span style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{t('REVIEW')}</span>
          {session.fileName && <span style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{session.fileName}</span>}
          <span style={{ color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }} data-testid="review-counter">
            {t('Move {n} of {total}', { n: String(index), total: String(timeline.length) })}
          </span>
          <div className="flex items-center gap-2 ml-auto flex-wrap">
            <button onClick={() => onIndex(0)} disabled={index === 0} style={navStyle(index === 0)} data-testid="review-start">{t('Start')}</button>
            <button onClick={() => onIndex(index - 1)} disabled={index === 0} style={navStyle(index === 0)} data-testid="review-prev">{t('Undo')}</button>
            <button onClick={() => onIndex(index + 1)} disabled={index >= timeline.length} style={navStyle(index >= timeline.length)} data-testid="review-next">{t('Redo')}</button>
            <button onClick={() => onIndex(timeline.length)} disabled={index >= timeline.length} style={navStyle(index >= timeline.length)} data-testid="review-end">{t('End')}</button>
          </div>
        </div>
        <input type="range" min={0} max={timeline.length} value={index} onChange={(event) => onIndex(Number(event.target.value))}
          aria-label={t('REVIEW')} data-testid="review-slider" style={{ width: '100%', accentColor: C.cyan }} />
        <div className="flex items-center gap-3 flex-wrap">
          <span style={{ color: C.steel, fontSize: 12 }} data-testid="review-next-turn">{nextText}</span>
          <span style={{ color: C.steelDim, fontSize: 11 }}>{t('Read-only replay. Pick any move to continue the game from that position — the opponent will answer anew.')}</span>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-3">
        <div style={{ border: `1px solid ${C.cyan}30`, background: C.graphite2 }} className="p-3 flex flex-col gap-2 min-w-0">
          <div className="flex items-center gap-3">
            <span style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{t('YOUR CONTAINER')}</span>
            <ScorePanel myClosed={youScore} oppClosed={oppScore} breakdown={`${closedYouRows.size}R · ${closedYouCols.size}C`} color={C.cyan} identity={youIdentity} testId="score-you" />
          </div>
          <div className="overflow-x-auto ps-board-wrap">
            <ContainerGrid filledCells={state.filledYou} closedRows={closedYouRows} closedCols={closedYouCols} deadCells={deadYou}
              cellSize={20} rows={ROWS} showJKSeparator pieces={piecesYou}
              highlightPiece={hoveredMove?.side === 'self' ? { cells: hoveredMove.cells } : undefined} />
          </div>
        </div>
        <div style={{ border: `1px solid ${C.steelDim}30`, background: C.graphite2 }} className="p-3 flex flex-col gap-2 min-w-0">
          <div className="flex items-center gap-3">
            <span style={{ color: C.steel, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{t('OPPONENT CONTAINER')}</span>
            <ScorePanel myClosed={oppScore} oppClosed={youScore} breakdown={`${closedOppRows.size}R · ${closedOppCols.size}C`} color={C.steelDim} identity={opponentIdentity} testId="score-opponent" />
          </div>
          <div className="overflow-x-auto ps-board-wrap">
            <ContainerGrid filledCells={state.filledOpp} closedRows={closedOppRows} closedCols={closedOppCols} deadCells={deadOpp}
              cellSize={18} rows={ROWS} showJKSeparator pieces={piecesOpp}
              highlightPiece={hoveredMove?.side === 'opponent' ? { cells: hoveredMove.cells } : undefined} />
          </div>
        </div>
      </div>

      <div style={{ border: `1px solid ${C.steelDim}30`, background: C.graphite2 }} className="p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{t('MOVES')}</span>
          <div className="flex items-center gap-3 flex-wrap">
            {continueHint && <span style={{ color: C.steelDim, fontSize: 11 }} data-testid="review-continue-hint">{continueHint}</span>}
            <button onClick={onContinue} disabled={!canContinue} data-testid="review-continue"
              style={{ background: canContinue ? C.cyan : C.steelDim, color: C.graphite, fontWeight: 700, fontSize: 12, padding: '7px 14px', opacity: canContinue ? 1 : 0.5 }}>
              {t('Continue from this move')}
            </button>
            <button onClick={onClose} data-testid="review-close"
              style={{ color: C.steel, border: `1px solid ${C.steelDim}60`, background: 'transparent', fontSize: 12, padding: '7px 14px' }}>
              {t('Close review')}
            </button>
          </div>
        </div>
        <div className="max-h-56 overflow-y-auto pr-1" data-testid="review-moves">
          {timeline.length === 0 ? (
            <p style={{ color: C.steelDim, fontSize: 12 }}>{t('The loaded game has no moves.')}</p>
          ) : timeline.map((move) => {
            const active = move.index === index
            const future = move.index > index
            return (
              <button key={move.index} onClick={() => onIndex(move.index)} data-testid={`review-move-${move.index}`}
                onMouseEnter={() => setHoverMoveIndex(move.index)}
                onMouseLeave={() => setHoverMoveIndex(null)}
                style={{
                  display: 'flex', gap: 10, width: '100%', textAlign: 'left', padding: '4px 8px', alignItems: 'baseline',
                  background: active ? `${C.cyan}18` : hoverMoveIndex === move.index ? `${C.cyan}10` : 'transparent',
                  border: `1px solid ${active ? C.cyan : 'transparent'}`,
                  color: future ? C.steelDim : C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 11,
                }}>
                <span style={{ color: C.steelDim, width: 18 }}>{move.index}</span>
                <span style={{ color: move.side === 'self' ? C.cyan : C.steel, width: 88 }}>{move.side === 'self' ? t('You') : t('Opponent')}</span>
                <span style={{ width: 30 }}>{`F${String(move.fig).padStart(2, '0')}`}</span>
                <span>{move.notation}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// TO_DO 31 (2026-11-20): the game behind the DevTest page and the player-facing Play
// page is ONE implementation — GameWorkbench — parameterized by variant. 'dev' renders
// the full control set (qualification, difficulty, engine internals, load timers);
// 'play' renders the player-facing game: fixed UnderLodar 15×11, easy engine, timers
// off unless the admin enables app_config 'game.timers_enabled'.
// Preconditions: variant/timers come from the caller; the caller owns flag reading.
// Postconditions: identical rule behavior in both variants (single source of truth).
// Invariants: no variant may present the local engine match as a rated server match.
/** Render the shared rated, practice, or development workbench. */
export function GameWorkbench({
  variant, timersEnabled, initialTierId, initialDifficulty, profile = null,
}: {
  variant: 'dev' | 'practice' | 'rated'
  timersEnabled: boolean
  initialTierId: number
  initialDifficulty: Difficulty
  profile?: PuzzleStowProfile | null
}) {
  const isDev = variant === 'dev'
  // Practice (Sergey, 2026-11-20, «смысл тренировки — это не игра… сам себе накидываешь»):
  // no opponent at all — the player picks figures for themselves and places them under
  // the full rule set (support, steps, overhang/fair-play protocol, return path, dead
  // cells, closures) for self-assessment. No coin, no opponent container, no engine.
  // Rated variant (Sergey, 2026-11-20: «Рейтинговую игру возвращаем»): the play page is
  // the rated queue placeholder — same layout, everything disabled, no engine, until the
  // server schedules real matches.
  const isRated = variant === 'rated'
  // Sergey, 2026-12-02: Practice is the player-facing table — both containers must
  // be visible without scrolling, so every panel compresses there. Dev/Test keeps
  // the roomier layout because it shows engine internals alongside the game.
  const compact = variant === 'practice'
  // Sergey, 2026-12-02: the player's timer is a choice, not a global switch — it
  // never starts on its own and the pre-game ON/OFF switch is the only way to arm
  // it. The admin `game.timers_enabled` flag only seeds the switch (it is OFF in
  // the defaults); Dev/Test passes true because that page exercises the timer code
  // itself. Practice has no engine clock: the local engine is a training aid there,
  // not a rival, so timing its moves adds nothing.
  const [playerTimerOn, setPlayerTimerOn] = useState(timersEnabled)
  const showPlayerTimer = playerTimerOn && !isRated
  const showEngineTimer = isDev && timersEnabled
  const { lang, t } = useLang()
  // Dev/Test score panels carry the signed-in player's profile avatar, nickname,
  // qualification and PvP W/L record; the built-in engine rival is shown as the
  // branded PuzzleStow Bot. Other variants keep the bare score panel.
  const [pvpRecord, setPvpRecord] = useState<{ wins: number; losses: number } | null>(null)
  useEffect(() => {
    if (!isDev || !profile?.id) return
    let cancelled = false
    // Two simple .eq() queries (no .or()) so RLS returns this user's own games
    // and the lightweight test Supabase stubs keep working.
    const asA = supabase
      .from('games')
      .select('player_a_id, player_b_id, winner_side')
      .eq('mode', 'tg_pvp')
      .eq('status', 'finished')
      .eq('player_a_id', profile.id)
    const asB = supabase
      .from('games')
      .select('player_a_id, player_b_id, winner_side')
      .eq('mode', 'tg_pvp')
      .eq('status', 'finished')
      .eq('player_b_id', profile.id)
    void Promise.all([asA, asB])
      .then(([resA, resB]) => {
        if (cancelled) return
        const byId = new Map<string, PvpOutcomeRow>()
        for (const row of [...(resA.data ?? []), ...(resB.data ?? [])] as PvpOutcomeRow[]) {
          byId.set(JSON.stringify([row.player_a_id, row.player_b_id, row.winner_side]), row)
        }
        setPvpRecord(pvpRecordFromGames([...byId.values()], profile.id))
      })
      .catch(() => { /* offline or RLS: leave the record hidden */ })
    return () => { cancelled = true }
  }, [isDev, profile?.id])
  const youIdentity = useMemo<ScorePanelIdentity | undefined>(
    () => (isDev
      ? {
          ...buildPlayerIdentity(profile, t('You')),
          qualification: profile?.game_qualification ?? null,
          wins: pvpRecord?.wins,
          losses: pvpRecord?.losses,
        }
      : undefined),
    [isDev, profile, t, pvpRecord],
  )
  const botIdentity = useMemo<ScorePanelIdentity>(
    () => ({ name: t('PuzzleStow Bot'), avatarUrl: BOT_AVATAR_URL }),
    [t],
  )
  // Qualification (TIERS[0] = UnderLodar) drives container size, not a fixed constant
  // (Sergey, 2026-09-09): UnderLodar plays the training 15×11 container (row K exposed);
  // winning 10 rated matches and passing the exam promotes to Lodar, which plays the
  // standard competitive 15×10 used by every tier above UnderLodar. The play variant
  // never renders the selector, so its initial value stays fixed for the whole match.
  const [qualTierId, setQualTierId] = useState<number>(initialTierId)
  const DEV_ROWS = qualTierId === 1 ? 11 : 10

  // The play variant fixes the engine difficulty (default easy); the selector that
  // would change it mid-match is dev-only, so the value stays put for the whole game.
  const [difficulty, setDifficulty] = useState<Difficulty>(initialDifficulty)
  const engine = useMemo(() => createOpponentEngine({ difficulty }), [difficulty])

  const [filledYou, setFilledYou] = useState<Set<string>>(new Set())
  const [filledOpp, setFilledOpp] = useState<Set<string>>(new Set())
  // Two independent 27-figure pools, one per player (PairSec_Спецификация_Final_2026.docx §7.1:
  // "у каждого контейнер и набор из 27 предметов-грузов" — EACH side has its own full 27, not one
  // pool shared between them). Sergey, 2026-09-08: "исчезают предметы ходов каждого игрока" / "после
  // 13-14 ходов фигур ни у кого не остаётся" — with a single shared usedIds, a figure requested for
  // EITHER side drained the SAME counter, so a match only ever covered 27 total placements between
  // both players (13-14 rounds) instead of 27 EACH (~27 rounds, 54 placements) per MVP_Rules.docx's
  // end condition "Оба игрока разместили все фигуры".
  const [usedForYou, setUsedForYou] = useState<Set<number>>(new Set())  // already requested FOR you (placed into your container)
  const [usedForOpp, setUsedForOpp] = useState<Set<number>>(new Set()) // already requested FOR the opponent (placed into theirs)
  // Placed-piece metadata (id + which cells are the reference dots) so the containers
  // can render numbers/dots on every placed figure, not just a flat filled-cell color.
  const [piecesYou, setPiecesYou] = useState<{ id: number; cells: Cells; dotIdx: number[] }[]>([])
  const [piecesOpp, setPiecesOpp] = useState<{ id: number; cells: Cells; dotIdx: number[] }[]>([])
  // Click-to-fill notation: 1 point for a single-dot figure, 2 for a two-dot figure.
  const [clickPoints, setClickPoints] = useState<{ r: number; c: number }[]>([])
  // Cell currently under the cursor over YOUR CONTAINER — used only to live-preview where
  // the second point of a two-point placement would land before it's actually clicked.
  const [hoverCell, setHoverCell] = useState<{ r: number; c: number } | null>(null)
  // TO_DO 64: Dev/Test-only opt-in Drag&Drop. Off by default so click-to-place and
  // notation remain the primary way to learn the loading rules; a drop only fills the
  // same clickPoints selection, so ghost, fair play, SUBMIT and logging stay canonical.
  const [dragDropEnabled, setDragDropEnabled] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [dragPoint, setDragPoint] = useState<{ x: number; y: number; cell: BoardCell | null } | null>(null)
  const yourBoardRef = useRef<HTMLDivElement>(null)

  const [coinState, setCoinState] = useState<'idle' | 'spinning' | 'done'>('idle')
  const [requester, setRequester] = useState<'you' | 'opp' | null>(null)

  const [incomingFigId, setIncomingFigId] = useState<number | null>(null)
  const [lastRequestToYou, setLastRequestToYou] = useState<number | null>(null)
  const [lastRequestToOpp, setLastRequestToOpp] = useState<number | null>(null)

  const [rotIdx, setRotIdx] = useState(0)
  const [notation, setNotation] = useState('')
  const [response, setResponse] = useState<string | null>(null)
  // Response/gameOver texts are stored already-translated; the default response
  // is rendered per-language via the fallback below, so the initial state is null.
  const responseText = response ?? t(isRated ? 'You have no scheduled games.' : 'Flip the coin to decide who requests first.')
  const responseIsError = response != null && (
    responseText.startsWith(t('Invalid: {reason}').split('{reason}')[0])
    || responseText.includes(t('opponent declined fair play. Choose a different placement.'))
  )
  const [pendingFairPlay, setPendingFairPlay] = useState<{ key: string } | null>(null)
  const [gameOver, setGameOver] = useState<string | null>(null)
  // TO_DO.docx 52 (dev/test only): a voluntary surrender must be confirmed before it
  // ends the match — one accidental click must not decide a game.
  const [concedeConfirm, setConcedeConfirm] = useState(false)
  const [log, setLog] = useState<{ id: number; t: number; text: string; cells?: Cells; side?: 'you' | 'opp' }[]>([])
  // Hovering a placement line in the LOG highlights that figure in its container.
  const [hoverLogId, setHoverLogId] = useState<number | null>(null)
  const [showInternals, setShowInternals] = useState(false)
  // Fair-play tallies, TO_DO 44c: IN = fair-play requests you RECEIVED from the opponent
  // (decisions you made), OUT = requests you SENT (decisions the opponent made). Each
  // counts APPROVED / DECLINED per the game protocol, for later per-player statistics.
  const [fairPlayIn, setFairPlayIn] = useState({ approved: 0, declined: 0 })
  const [fairPlayOut, setFairPlayOut] = useState({ approved: 0, declined: 0 })
  const logIdRef = useRef(0)
  // When the figure currently incoming to YOU was requested — start of the "time spent on
  // load" window the log reports for your placements.
  const requestedAtRef = useRef<number>(Date.now())
  // TO_DO 43 (2026-10-26 numbering): per-player load timers on the test page.
  // "Таймер данной загрузки" opens when a load request ARRIVES for that player
  // (the engine requests a figure for you / you request one for the opponent)
  // and closes when that same player SENDS their own next request — so the
  // window spans the placement AND the choice of what to request next, exactly
  // per the TO_DO wording ("заканчивается после отсылки своего запроса"). The
  // log's "spent" field covers only the placement half of that window; the
  // timer is the wider, TO_DO-defined measure. "Таймер общего времени" = sum of
  // every closed window of that player. The engine decides synchronously, so
  // its windows are near-zero — honest, not a bug.
  // Sergey, 2026-12-02 CANON (timed tiers from MidLod): this window IS the response
  // time used for qualification — thinking through the placement of the requested
  // figure PLUS thinking through the response request. Never substitute the log's
  // "spent" field (placement only) when the timed tiers are implemented.
  const loadStartRef = useRef<{ you: number | null; opp: number | null }>({ you: null, opp: null })
  const [loadTotals, setLoadTotals] = useState<{ you: number; opp: number }>({ you: 0, opp: 0 })
  const [, setTimersTick] = useState(0)
  // Sergey, 2026-12-02: the 10-minute limit is a one-shot rule per game — once it
  // has fired the switch stays off until a new game is started.
  const timerAutoOffRef = useRef(false)

  /** Opens a player's current-load window at the instant a load request reaches them. */
  function startLoadTimer(player: 'you' | 'opp') {
    if (player === 'you' ? !showPlayerTimer : !showEngineTimer) return
    loadStartRef.current[player] = Date.now()
    // Force a render so the chip flips to "running" in the same frame — the 1s tick
    // effect alone would only notice on its next dependency change.
    setTimersTick(t => (t + 1) % 1e9)
  }

  /** Closes a player's open window (no-op if none) and banks its elapsed time into their total. */
  function endLoadTimer(player: 'you' | 'opp') {
    const started = loadStartRef.current[player]
    if (started == null) return
    loadStartRef.current[player] = null
    const elapsed = Date.now() - started
    setLoadTotals(t => (player === 'you' ? { ...t, you: t.you + elapsed } : { ...t, opp: t.opp + elapsed }))
  }
  // Structured mirror of the placement log lines, kept separately from the display strings
  // so the PDF export (Sergey, 2026-09-08: "Экспорт лога в PDF, как отчёта по игре в
  // задокументированном формате") builds its table from real fields instead of re-parsing
  // formatted text.
  const [moveRecords, setMoveRecords] = useState<LogMoveRecord[]>([])
  const [gameStartInfo, setGameStartInfo] = useState<{ date: string; time: string } | null>(null)
  const [gameEndInfo, setGameEndInfo] = useState<{ date: string; time: string; message: string; youScore: number; oppScore: number } | null>(null)

  // Task #43 — canonical matchlog for Dev/Test and Practice. Format v1 fixes
  // `board.rows: 11`, so the 15×10 competitive tier cannot be represented without a
  // format change; in that tier the canonical log is honestly disabled and the page
  // says so. Practice records both containers so a saved game can be reviewed and
  // forked against the engine.
  const matchlogEnabled = (isDev || variant === 'practice') && DEV_ROWS === 11
  const freshMatchRecord = () => createMatch({ mode: isDev ? 'practice' : isRated ? 'rated' : 'practice' })
  const [matchYou, setMatchYou] = useState<MatchRecord>(freshMatchRecord)
  const [matchOpp, setMatchOpp] = useState<MatchRecord>(freshMatchRecord)
  const matchYouRef = useRef(matchYou)
  const matchOppRef = useRef(matchOpp)
  const pendingMatchRef = useRef<PendingMatchMove | null>(null)
  const [showMatchlog, setShowMatchlog] = useState(false)
  // Dev/Test only: save/load the whole self+opponent bundle through the system file dialog.
  const [devFileNotice, setDevFileNotice] = useState<string | null>(null)
  // Practice: file notice for save/load and the open read-only review session.
  const [practiceNotice, setPracticeNotice] = useState<{ text: string; error: boolean } | null>(null)
  const [review, setReview] = useState<ReviewSession | null>(null)

  // Each entry needs a stable, collision-free key: two pushLog calls in the same
  // synchronous handler (e.g. "You request X" immediately followed by "Opponent
  // places X") can land in the same millisecond, so entry.t alone was not a safe
  // React key — colliding keys made the list mis-reconcile and duplicate old rows
  // on screen every time a new one was pushed, which is why LOG grew far faster
  // than the real number of events and blew past its own bottom alignment with
  // the containers above it.
  const pushLog = (text: string, placement?: { cells: Cells; side: 'you' | 'opp' }) =>
    setLog(l => [{ id: ++logIdRef.current, t: Date.now(), text, ...(placement ?? {}) }, ...l].slice(0, 40))
  // Small color-coding for the log — works for EN/RU/BY log lines (pushed already-translated).
  function logColor(text: string): string {
    if (/^opponent wins|^победил соперник|^перамог сапернік/i.test(text)) return C.red
    // TO_DO 52: a surrender is a loss, even though its sentence starts with "You".
    if (/conced|признали поражение|прызналі паражэнне/i.test(text)) return C.red
    if (/^you win|^выигр|^вы перамагл/i.test(text)) return C.green
    if (/\blose\b|прайгра|проиграл/i.test(text)) return C.red
    if (/\bdraw\b|ничья|нічыя/i.test(text)) return C.blue
    if (/^You|^Вы\b/.test(text)) return C.cyan
    return C.steel
  }

  // One structured line per placement — player, when, how long it took to decide, the
  // PuzzleStow notation for where it landed, any row/column it just closed, and the running
  // score right after this load (Sergey, 2026-09-08 log-format request).
  function logPlacement(player: 'You' | 'Opponent', fig: Figure, cells: Cells, at: number, spentMs: number, newlyClosed: string[], youScore: number, oppScore: number) {
    const dotPoints = fig.dots.map(idx => ({ r: cells[idx][0], c: cells[idx][1] }))
    const placement = formatNotation(fig.id, dotPoints, DEV_ROWS)
    const closedText = newlyClosed.length ? t(' — {closed}', { closed: newlyClosed.join(', ') }) : ''
    pushLog(t('{player} — {date} {time} — spent {dur} — placed {fig} at {notation}{closed} — Score {y}:{o}', {
      player: t(player), date: logDate(at), time: logTime(at), dur: logDuration(spentMs),
      fig: fig.label, notation: placement, closed: closedText, y: youScore, o: oppScore,
    }), { cells, side: player === 'You' ? 'you' : 'opp' })
    setMoveRecords(prev => [...prev, {
      player, date: logDate(at), time: logTime(at), spentLabel: logDuration(spentMs),
      figureLabel: fig.label, notation: placement, closed: newlyClosed, youScore, oppScore,
    }])
  }

  // TO_DO 43: one shared 1s tick that re-renders the timer readouts while any
  // window is running. Stops entirely when no window is open, the game is over,
  // or the player timer is off, so idle pages don't burn a render per second.
  // Sergey, 2026-12-02: when an armed player timer reaches 10 minutes on a single
  // thinking window, switch it off and say so in the log — the rule protects a
  // player who stepped away from being timed for the rest of the game.
  useEffect(() => {
    if (gameOver || requester === null || !showPlayerTimer) return
    const id = window.setInterval(() => {
      setTimersTick(t => (t + 1) % 1e9)
      const started = loadStartRef.current.you
      if (started != null && !timerAutoOffRef.current && Date.now() - started > 10 * 60 * 1000) {
        timerAutoOffRef.current = true
        endLoadTimer('you')
        setPlayerTimerOn(false)
        pushLog(t('Timer switched off — more than 10 minutes spent on one move.'))
      }
    }, 1000)
    return () => window.clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOver, requester, showPlayerTimer])

  // A "pass" event -- a requested figure has nowhere legal to go, or no figure is left
  // that can be requested -- ends the game exactly like a placement does, but wasn't a
  // placement, so it needs its own structured row (no notation, no time-spent) alongside
  // logPlacement's, purely so the exported report shows what actually caused the ending
  // instead of jumping straight from the last placement to the Result line.
  function logPass(player: 'You' | 'Opponent', figureLabel: string, youScore: number, oppScore: number) {
    const at = Date.now()
    setMoveRecords(prev => [...prev, {
      player, date: logDate(at), time: logTime(at), spentLabel: '—',
      figureLabel, notation: '—', closed: [], youScore, oppScore,
    }])
  }

  function logGameEnd(message: string, youScore: number, oppScore: number) {
    const at = Date.now()
    // TO_DO 43: the game is over — any load window still open will never meet
    // its documented end (the player never sent their next request), so close
    // both at the ending instant; totals then reflect every real second spent.
    endLoadTimer('you')
    endLoadTimer('opp')
    // No next request will arrive: keep the placement window only, honestly
    // marked as non-qualification in the canonical record.
    finalizePendingMatch(null)
    pushLog(t('Game ended — {date} {time} — Final score {y}:{o} — {msg}', { date: logDate(at), time: logTime(at), y: youScore, o: oppScore, msg: message }))
    setGameEndInfo({ date: logDate(at), time: logTime(at), message, youScore, oppScore })
  }

  /** Complete a pending move when that side sends its next request (or the game ends). */
  function finalizePendingMatch(responseRequestedAt: number | null) {
    const pending = pendingMatchRef.current
    if (!pending) return
    pendingMatchRef.current = null
    if (!matchlogEnabled) return
    const placementMs = Math.max(0, pending.answeredAt - pending.requestedAt)
    const responseMs = placementMs + (responseRequestedAt == null ? 0 : Math.max(0, responseRequestedAt - pending.answeredAt))
    const timing: MoveTiming = {
      requestedAt: new Date(pending.requestedAt).toISOString(),
      answeredAt: new Date(pending.answeredAt).toISOString(),
      responseMs,
      qualification: responseRequestedAt != null,
    }
    if (responseRequestedAt != null) {
      // The second think interval starts the moment the placement landed.
      timing.responseRequestedAt = new Date(pending.answeredAt).toISOString()
      timing.responseAnsweredAt = new Date(responseRequestedAt).toISOString()
    }
    const targetRef = pending.side === 'self' ? matchYouRef : matchOppRef
    const setTarget = pending.side === 'self' ? setMatchYou : setMatchOpp
    try {
      const next = appendMove(targetRef.current, {
        side: pending.side,
        fig: pending.fig.id,
        dots: pending.dots,
        timing,
        result: pending.result,
      })
      targetRef.current = next
      setTarget(next)
    } catch (error) {
      // The engine match must never break because of a diagnostic record.
      pushLog(t('Matchlog rejected a move: {reason}', { reason: (error as Error).message }))
    }
  }

  // PDF game report (Sergey, 2026-09-08) — same fields the on-screen log now carries
  // (player, date, load time, time spent, PuzzleStow notation, row/column closed, running
  // score), laid out as a proper document instead of a scrollback dump: brand wordmark,
  // Stow Blue / Cargo Graphite from PuzzleStow_Brandbook_v1.1.docx, monospace for
  // coordinates (Courier — the closest built-in jsPDF font to the brand's JetBrains Mono).
  function exportGameReportPdf() {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' })
    const margin = 40
    const STOW_BLUE: [number, number, number] = [31, 79, 130]
    const GRAPHITE: [number, number, number] = [28, 31, 38]
    const STEEL: [number, number, number] = [163, 169, 181]
    const DECK: [number, number, number] = [245, 247, 250]

    doc.setFont('helvetica', 'bold')
    doc.setFontSize(18)
    doc.setTextColor(...STOW_BLUE)
    doc.text('PUZZLESTOW', margin, 50)
    doc.setFontSize(12)
    doc.setTextColor(...GRAPHITE)
    doc.text('Game Report — Dev/Test Environment', margin, 68)

    let y = 92
    const metaLine = (label: string, value: string) => {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...GRAPHITE)
      doc.text(`${label}:`, margin, y)
      doc.setFont('helvetica', 'normal')
      doc.text(value, margin + 100, y)
      y += 16
    }
    metaLine('Difficulty', difficulty)
    if (gameStartInfo) metaLine('Started', `${gameStartInfo.date} ${gameStartInfo.time}`)
    if (gameEndInfo) metaLine('Ended', `${gameEndInfo.date} ${gameEndInfo.time}`)
    metaLine('Final score', gameEndInfo ? `${gameEndInfo.youScore}:${gameEndInfo.oppScore}` : `${closedYouTotal}:${closedOppTotal}`)
    if (gameEndInfo) metaLine('Result', gameEndInfo.message)
    if (matchlogEnabled) {
      metaLine('Matchlog self', `${matchYou.moves.length} moves · ${matchYou.checksum.slice(0, 19)}…`)
      metaLine('Matchlog opponent', `${matchOpp.moves.length} moves · ${matchOpp.checksum.slice(0, 19)}…`)
    } else {
      metaLine('Matchlog', t('Matchlog disabled — format v1 supports 15×11 only.'))
    }

    autoTable(doc, {
      startY: y + 8,
      head: [['#', 'Player', 'Date', 'Time', 'Spent', 'Figure', 'Placement', 'Closed', 'Score']],
      body: moveRecords.map((m, i) => [
        String(i + 1), m.player, m.date, m.time, m.spentLabel, m.figureLabel, m.notation,
        m.closed.length ? m.closed.join(', ') : '—', `${m.youScore}:${m.oppScore}`,
      ]),
      styles: { font: 'courier', fontSize: 8, cellPadding: 4, textColor: GRAPHITE },
      headStyles: { fillColor: STOW_BLUE, textColor: DECK, font: 'helvetica', fontStyle: 'bold', fontSize: 9 },
      alternateRowStyles: { fillColor: DECK },
      margin: { left: margin, right: margin },
    })

    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 8
    doc.setFontSize(9)
    doc.setTextColor(...STEEL)
    const generatedAt = Date.now()
    doc.text(`Generated ${logDate(generatedAt)} ${logTime(generatedAt)} — local engine only, not the server-authoritative record.`, margin, finalY + 22)
    // TO_DO 40: official document — spell out where the figure number and the two
    // reference dots live in the notation.
    doc.text('Notation: [2-digit figure number][dot1 row][dot1 col][dot2 row][dot2 col] — dot1/dot2 are the reference dots printed on the figure (red = dot 1, placed first).', margin, finalY + 36)

    const filenameDate = gameStartInfo?.date ?? logDate(generatedAt)
    doc.save(`PuzzleStow_Game_Report_${filenameDate}.pdf`)
  }

  const availableFigures = FIGURES.filter(f => !usedForYou.has(f.id))
  // TO_DO 30 engine planning context: the opponent engine reasons about which
  // figures it might still receive/placement quality on its own board, and (hard
  // level) about what it hands the human. ownAvailable/humanAvailable already
  // exclude the used figure sets; the anti-repeat rule stays the caller's job
  // (chooseFigureToRequest applies it to `available` itself).
  const engineContext = useMemo(() => ({
    rows: DEV_ROWS,
    ownFilled: filledOpp,
    ownAvailable: FIGURES.filter(f => !usedForOpp.has(f.id)),
    humanFilled: filledYou,
    humanAvailable: availableFigures,
  }), [DEV_ROWS, filledOpp, usedForOpp, filledYou, availableFigures])
  const incomingFig = incomingFigId != null ? FIGURES.find(f => f.id === incomingFigId) ?? null : null
  const orientations = incomingFig ? getOrientations(incomingFig.cells) : []
  // Dead/X cells (TO_DO.docx, 2026-09-08): purely geometric — cells with no path of
  // empty cells up to the open top of the container are walled in, period, independent
  // of which figures remain (see rules.ts computeDeadCells for why that's the model).
  const deadYou = useMemo(() => computeDeadCells(filledYou, DEV_ROWS), [filledYou, DEV_ROWS])
  const deadOpp = useMemo(() => computeDeadCells(filledOpp, DEV_ROWS), [filledOpp, DEV_ROWS])
  const closedYou = closedRows(filledYou, DEV_ROWS, deadYou)
  const closedOpp = closedRows(filledOpp, DEV_ROWS, deadOpp)
  const closedYouCols = closedCols(filledYou, DEV_ROWS, deadYou)
  const closedOppCols = closedCols(filledOpp, DEV_ROWS, deadOpp)
  // "closed" for win/score purposes is rows AND columns combined — a completed column
  // counts exactly like a completed row (TO_DO.docx: check highlighting of vertical AND
  // horizontal rows).
  const closedYouTotal = closedYou.size + closedYouCols.size
  const closedOppTotal = closedOpp.size + closedOppCols.size
  // Once the game has ended, gameEndInfo carries the one authoritative final score (which may be
  // a forced 5, see item 17's follow-up) -- prefer it over the still-live closed counts so the
  // panels/headers agree with the end-of-game banner and log line instead of showing a stale tally.
  const displayYouScore = gameOver && gameEndInfo ? gameEndInfo.youScore : closedYouTotal
  const displayOppScore = gameOver && gameEndInfo ? gameEndInfo.oppScore : closedOppTotal
  // Sergey, 2026-11-20: qualification and difficulty are frozen while a game is in
  // progress — both selects drive engine/board state and must not change mid-match.
  const gameInProgress = requester !== null && !gameOver
  // Click-to-fill (item 8 follow-up): two-dot figures need point1+point2, single-dot
  // figures place from one anchor click (using the rotation buttons for orientation).
  const pointsNeeded = incomingFig ? (incomingFig.dots.length >= 2 ? 2 : 1) : 0

  // Keep the notation field in sync with whatever's been clicked on YOUR CONTAINER so far.
  useEffect(() => {
    if (!incomingFig || clickPoints.length < pointsNeeded) return
    // Click order IS notation order: dot1 is whichever point was clicked first, dot2 the
    // second — exactly like typing "10A12C14" by hand means "dot1 at A12, dot2 at C14", not
    // "whichever of these two is physically left". Click-to-fill is a shortcut for typing the
    // field, so it must reproduce the same order, not re-sort by column.
    setNotation(formatNotation(incomingFig.id, clickPoints.slice(0, pointsNeeded), DEV_ROWS))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clickPoints, incomingFig?.id, pointsNeeded])

  // Faint outline of where the current click-selection (or its rotation) would land —
  // "слабо видимые контуры фигуры" — purely visual, Submit still does the real check.
  const ghostPlacement = useMemo(() => {
    if (!incomingFig || clickPoints.length < pointsNeeded) return null
    const clicked = clickPoints.slice(0, pointsNeeded)
    const cells = pointsNeeded === 2
      ? computePlacementFromDots(incomingFig, clicked)
      : computePlacementFromAnchor(incomingFig, rotIdx, clicked[0])
    if (!cells) return null
    // Same check submitPlacement will run — lets the ghost outline itself turn red
    // when the current click-selection would actually be rejected.
    const result = checkPlacement(cells, filledYou, DEV_ROWS)
    // A placement that goes outside the container has cell coordinates outside the grid
    // itself — drawing that outline would spill the dashed rect past the container's own
    // border. Don't draw it; say so instead.
    if (!result.ok && result.reason === 'Placement goes outside the container') {
      return { set: undefined, valid: false, outOfBoundsMessage: result.reason }
    }
    return { set: new Set(cells.map(([r, c]) => cellKey(r, c))), valid: result.ok, outOfBoundsMessage: undefined }
  }, [incomingFig, clickPoints, pointsNeeded, rotIdx, filledYou, DEV_ROWS])

  // Live hover preview for the SECOND point of a two-point figure: once point1 is fixed,
  // only up to 4 orientations remain and usually just 1-2 (or none) are legal — rather than
  // making the player click-and-check by trial and error, outline what THIS hovered cell
  // would produce, red when the orientation is geometrically reachable but the game rules
  // reject it (collision, overhang). When NO orientation reaches the hovered cell at all,
  // stay silent instead of flashing a red marker — that's the expected outcome for most
  // candidate cells (only 1-2 of 4 orientations are ever reachable from a fixed point1), and
  // painting something there every time was itself the source of the reported flakiness.
  const hoverPreview = useMemo(() => {
    if (!incomingFig || !hoverCell || pointsNeeded !== 2 || clickPoints.length !== 1) return null
    const [p1] = clickPoints
    if (p1.r === hoverCell.r && p1.c === hoverCell.c) return null
    // STRICT dot-order canon (Sergey, 2026-11-18): point1 = first click and the figure
    // rotates AROUND it until the figure's dot2 meets the hovered cell. The mirrored
    // reading (hovered cell = dot1) is NEVER previewed — it was not chosen.
    const cells = computePlacementFromDots(incomingFig, [p1, hoverCell])
    if (!cells) return null
    const result = checkPlacement(cells, filledYou, DEV_ROWS)
    if (!result.ok && result.reason === 'Placement goes outside the container') return null
    return { set: new Set(cells.map(([r, c]) => cellKey(r, c))), valid: result.ok }
  }, [incomingFig, hoverCell, clickPoints, pointsNeeded, filledYou, DEV_ROWS])

  // Live Drag&Drop preview (TO_DO 64): the dragged figure is anchored by its first
  // reference dot under the pointer; the same checkPlacement verdict colors the ghost
  // as in click mode so an illegal drop reads red before the player releases.
  const dragPreview = useMemo(() => {
    if (!dragDropEnabled || !dragActive || !dragPoint?.cell || !incomingFig || gameOver) return null
    const placement = placementFromDragAnchor(incomingFig, rotIdx, dragPoint.cell)
    const result = checkPlacement(placement.cells, filledYou, DEV_ROWS)
    if (!result.ok && result.reason === 'Placement goes outside the container') {
      return { set: undefined, valid: false, outOfBoundsMessage: result.reason }
    }
    return {
      set: new Set(placement.cells.map(([r, c]) => cellKey(r, c))),
      valid: result.ok,
      outOfBoundsMessage: undefined,
    }
  }, [dragDropEnabled, dragActive, dragPoint, incomingFig, rotIdx, filledYou, DEV_ROWS, gameOver])

  const displayGhost = dragPreview ?? ghostPlacement ?? hoverPreview
  const ghostCells = displayGhost?.set
  const ghostValid = displayGhost?.valid ?? true
  const ghostOutOfBoundsMessage = dragPreview?.outOfBoundsMessage ?? ghostPlacement?.outOfBoundsMessage

  // Window-level pointer tracking for Drag&Drop (TO_DO 64): moving updates the hover
  // cell, releasing over the board commits the same dot anchors a click pair would
  // produce; releasing outside, pointercancel or Escape cancels without changing the
  // current selection. Listeners exist only while a drag is active.
  useEffect(() => {
    if (!dragDropEnabled || !dragActive) return
    const cellSize = compact ? 20 : 24
    function cellAt(clientX: number, clientY: number): BoardCell | null {
      const svg = yourBoardRef.current?.querySelector('svg')
      if (!svg) return null
      return pointerToBoardCell(clientX, clientY, svg.getBoundingClientRect(), cellSize, DEV_ROWS)
    }
    function handleMove(event: PointerEvent) {
      setDragPoint({ x: event.clientX, y: event.clientY, cell: cellAt(event.clientX, event.clientY) })
    }
    function handleUp(event: PointerEvent) {
      const cell = cellAt(event.clientX, event.clientY)
      setDragActive(false)
      setDragPoint(null)
      if (!cell || !incomingFig || gameOver) return
      setClickPoints(placementFromDragAnchor(incomingFig, rotIdx, cell).points)
    }
    function handleCancel() { setDragActive(false); setDragPoint(null) }
    function handleKey(event: KeyboardEvent) { if (event.key === 'Escape') handleCancel() }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
    window.addEventListener('pointercancel', handleCancel)
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      window.removeEventListener('pointercancel', handleCancel)
      window.removeEventListener('keydown', handleKey)
    }
  }, [dragDropEnabled, dragActive, incomingFig, rotIdx, gameOver, compact, DEV_ROWS])

  // Sergey, 2026-11-19 (fair-play UX canon): the >50 % overhang verdict must be visible
  // AT FIXATION, before any submit — the red ghost already flags it; here we surface the
  // offer «order fair play» next to SUBMIT. The request to the opponent goes out ONLY
  // when the player orders it (orderFairPlay below); then the regulation runs: approval
  // → submit again to confirm, decline → choose a different placement.
  const [fairPlayOffer, setFairPlayOffer] = useState<{ key: string; pct: number } | null>(null)
  useEffect(() => {
    if (!incomingFig || gameOver || clickPoints.length < pointsNeeded) { setFairPlayOffer(null); return }
    const clicked = clickPoints.slice(0, pointsNeeded)
    const cells = pointsNeeded === 2
      ? computePlacementFromDots(incomingFig, clicked)
      : computePlacementFromAnchor(incomingFig, rotIdx, clicked[0])
    if (!cells) { setFairPlayOffer(null); return }
    const key = [...cells].map(([r, c]) => cellKey(r, c)).sort().join('|')
    const result = checkPlacement(cells, filledYou, DEV_ROWS)
    if (result.ok || !result.needsFairPlay) { setFairPlayOffer(null); return }
    setFairPlayOffer({ key, pct: Math.round((result.overhangRatio ?? 0) * 100) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingFig, clickPoints, pointsNeeded, rotIdx, filledYou, gameOver])

  function orderFairPlay() {
    if (!incomingFig || gameOver || !fairPlayOffer) return
    // Same resolution as submitPlacement: click order is the dot order; typed text only
    // when it no longer matches what the clicks would generate.
    const clicked = clickPoints.slice(0, pointsNeeded)
    const clickGenerated = clicked.length >= pointsNeeded && pointsNeeded > 0
      ? formatNotation(incomingFig.id, clicked, DEV_ROWS)
      : null
    const usingClicks = clickGenerated != null && notation === clickGenerated
    let cells: ReturnType<typeof computePlacementFromDots>
    if (usingClicks) {
      cells = pointsNeeded === 2
        ? computePlacementFromDots(incomingFig, clicked)
        : computePlacementFromAnchor(incomingFig, rotIdx, clicked[0])
    } else {
      const parsed = parseNotation(notation, DEV_ROWS)
      if ('error' in parsed) { setResponse(t('Invalid: {reason}', { reason: translateEngineText(lang, parsed.error) })); return }
      cells = parsed.points.length >= 2
        ? computePlacementFromDots(incomingFig, parsed.points)
        : computePlacementFromAnchor(incomingFig, rotIdx, parsed.points[0])
    }
    if (!cells) return
    const cellsKey = [...cells].map(([r, c]) => cellKey(r, c)).sort().join('|')
    if (cellsKey !== fairPlayOffer.key) { setFairPlayOffer(null); return }
    const result = checkPlacement(cells, filledYou, DEV_ROWS)
    if (result.ok || !result.needsFairPlay) { setFairPlayOffer(null); return }
    const fp = engine.respondToFairPlay(result.overhangRatio ?? 0)
    const engineApproved = fp.kind === 'fair_play_response' && fp.approve
    // Sergey's overhang canon (2026-12-04 — support POINTS, not supported cells) puts an
    // X-pentomino standing on its single bottom tip at 67 %: F16 has NO fair-play-clean
    // placement on a virgin floor. A veto there would not judge an avoidable excess —
    // it would simply make a legal figure unplaceable, which no rule intends. The
    // opponent keeps its veto only while a clean alternative actually exists.
    const cleanAlternative = enumeratePlacements(incomingFig, filledYou, DEV_ROWS).length > 0
    const approved = engineApproved || !cleanAlternative
    pushLog(t('Fair-play check ({pct}% unsupported): opponent says "{msg}"', { pct: Math.round((result.overhangRatio ?? 0) * 100), msg: translateEngineText(lang, fp.message) }))
    if (!engineApproved && !cleanAlternative) {
      pushLog(t('No fair-play-clean placement exists for {label} — the opponent cannot veto the only legal spot.', { label: incomingFig.label }))
    }
    // 44c: one OUTGOING request = one OUT tally entry, guarded by the cells key.
    if (pendingFairPlay?.key !== cellsKey) {
      setFairPlayOut(o => approved
        ? { ...o, approved: o.approved + 1 }
        : { ...o, declined: o.declined + 1 })
    }
    if (approved) {
      setPendingFairPlay({ key: cellsKey })
      setFairPlayOffer(null)
      setResponse(`${t(result.reason ?? '')} — ${t('opponent agreed via fair play. Submit again to confirm.')}`)
    } else {
      setResponse(`${t(result.reason ?? '')} — ${t('opponent declined fair play. Choose a different placement.')}`)
    }
  }

  function handleYourContainerClick(r: number, c: number) {
    if (!incomingFig || gameOver) return
    setClickPoints(prev => (prev.length >= pointsNeeded ? [{ r, c }] : [...prev, { r, c }]))
  }

  /**
   * Begin dragging the incoming figure on Dev/Test (TO_DO 64; opt-in, off by default).
   * Preconditions: isDev, dragDropEnabled, an incoming figure is pending, game is live.
   * Postconditions: drag state is active; the red dot1 anchors to the pointer cell.
   * Invariants: does nothing in other variants or while Drag&Drop is switched off.
   */
  function startFigureDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!isDev || !dragDropEnabled || !incomingFig || gameOver) return
    event.preventDefault()
    setDragActive(true)
    setDragPoint({ x: event.clientX, y: event.clientY, cell: null })
  }

  function requestForOpp(fig: Figure) {
    if (gameOver || requester !== 'you') return
    // Your outgoing request closes the qualification window of your last placement.
    finalizePendingMatch(Date.now())
    const requestedAt = Date.now()
    // TO_DO 43: your outgoing request both CLOSES your current-load window (you
    // have just sent your request — that's the window's documented end) and
    // OPENS the opponent's (a load request just arrived for them).
    endLoadTimer('you')
    startLoadTimer('opp')
    setUsedForOpp(prev => new Set(prev).add(fig.id))
    setLastRequestToOpp(fig.id)
    pushLog(t('You request {fig} for the opponent.', { fig: fig.label }))
    const decision = engine.decidePlacement(fig, filledOpp, DEV_ROWS, engineContext)
    if (decision.kind === 'pass') {
      pushLog(t('Opponent: {msg}', { msg: translateEngineText(lang, decision.message) }))
      logPass('Opponent', `${fig.label} — ${t('no legal placement')}`, 5, closedOppTotal)
      logGameEnd(t('You win — the opponent has no legal placement for that figure.'), 5, closedOppTotal)
      setGameOver(t('You win — the opponent has no legal placement for that figure.'))
      return
    }
    if (decision.kind === 'place') {
      const before = filledOpp
      const next = new Set(filledOpp)
      decision.cells.forEach(([r, c]) => next.add(cellKey(r, c)))
      setFilledOpp(next)
      setPiecesOpp(prev => [...prev, { id: fig.id, cells: decision.cells, dotIdx: fig.dots }])
      const deadBefore = computeDeadCells(before, DEV_ROWS)
      const deadAfter = computeDeadCells(next, DEV_ROWS)
      const rowsBefore = closedRows(before, DEV_ROWS, deadBefore)
      const rowsAfter = closedRows(next, DEV_ROWS, deadAfter)
      const colsBefore = closedCols(before, DEV_ROWS, deadBefore)
      const colsAfter = closedCols(next, DEV_ROWS, deadAfter)
      const newlyClosed = [
        ...[...rowsAfter].filter(r => !rowsBefore.has(r)).map(r => t('Row {letter} closed', { letter: rowToLetter(r, DEV_ROWS) })),
        ...[...colsAfter].filter(c => !colsBefore.has(c)).map(c => t('Column {n} closed', { n: c })),
      ]
      const oppClosedAfter = rowsAfter.size + colsAfter.size
      logPlacement('Opponent', fig, decision.cells, Date.now(), Date.now() - requestedAt, newlyClosed, closedYouTotal, oppClosedAfter)
      // Sergey, 2026-12-04: with the support-point overhang metric the engine may have
      // no fair-play-clean spot at all (plus F16 on a bare floor). It then asks for fair
      // play explicitly instead of passing, and the ask is logged like a real request.
      const check = checkPlacement(decision.cells, before, DEV_ROWS, decision.fairPlay === true)
      if (decision.fairPlay) {
        pushLog(t('Opponent asks for fair play — {pct}% of the contact footprint hangs.', { pct: String(Math.round((check.overhangRatio ?? 0) * 100)) }))
      }
      pendingMatchRef.current = {
        side: 'opponent',
        fig,
        cells: decision.cells,
        dots: fig.dots.map(i => decision.cells[i] as Cell),
        requestedAt,
        answeredAt: Date.now(),
        result: {
          ok: true,
          reason: null,
          overhangPermille: Math.round((check.overhangRatio ?? 0) * 1000),
          fairPlay: decision.fairPlay === true,
          newDead: deadAfter.size - deadBefore.size,
          sealsExit: !hasReturnPath(next, DEV_ROWS, decision.cells),
        },
      }
      // TO_DO 44d for the opponent (2026-11-19, report (4)): as a desperate last
      // resort the engine may place a load that seals its own exit — the move is
      // legal (44e), the loss is honest and declared AFTER it lands, exactly like
      // the player's own 44d check above. Score per Official_Rules end-variant:
      // loser keeps the rows closed so far, winner gets 5.
      if (!hasReturnPath(next, DEV_ROWS, decision.cells)) {
        const msg = t('Opponent loses — its last load sealed the way back to the container exit (44d).')
        logGameEnd(msg, 5, oppClosedAfter)
        setGameOver(msg)
        return
      }
      if (oppClosedAfter >= 5) {
        logGameEnd(t('Opponent wins — 5 rows/columns closed.'), closedYouTotal, oppClosedAfter)
        setGameOver(t('Opponent wins — 5 rows/columns closed.'))
        return
      }
    }
    setRequester('opp')
    setResponse(t('Waiting for the opponent to request a figure from you…'))
  }

  // Opponent's turn to request a figure for you, whenever it becomes their turn.
  useEffect(() => {
    if (requester !== 'opp' || incomingFigId != null || gameOver) return
    // The engine's own next request closes its last placement window.
    finalizePendingMatch(Date.now())
    const decision = engine.chooseFigureToRequest(availableFigures, lastRequestToOpp, engineContext)
    if (decision.kind !== 'request') return
    setUsedForYou(prev => new Set(prev).add(decision.figureId))
    setLastRequestToYou(decision.figureId)
    setIncomingFigId(decision.figureId)
    requestedAtRef.current = Date.now() // starts the "time spent on load" clock for your placement
    // TO_DO 43: this request IS the opponent's outgoing request (closes their
    // window) and it simultaneously arrives TO you (opens yours).
    endLoadTimer('opp')
    startLoadTimer('you')
    setRotIdx(0)
    setClickPoints([])
    setResponse(t('Opponent: {msg}', { msg: translateEngineText(lang, decision.message) }))
    pushLog(t('Opponent requests {fig} from you.', { fig: FIGURES.find(f => f.id === decision.figureId)?.label ?? '' }))
    const fig = FIGURES.find(f => f.id === decision.figureId)!
    if (!canPlaceAnywhere(fig, filledYou, DEV_ROWS)) {
      logPass('You', `${fig.label} — ${t('no legal placement')}`, closedYouTotal, 5)
      logGameEnd(t('Opponent wins — you have no legal placement for the requested figure.'), closedYouTotal, 5)
      setGameOver(t('Opponent wins — you have no legal placement for the requested figure.'))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requester, incomingFigId, gameOver])

  // Sergey, 2026-09-08 ("После закрытия ряда набор грузов соперника недоступен для выбора -
  // нет возможности продолжать игру" -> confirmed rule: "нет возможности хода ... ты проиграл"):
  // it's your turn to pick a figure from your own 27 to request for the opponent, but every
  // figure is either already requested (usedForOpp) or blocked by the anti-repeat "защита от
  // дурака" rule (fig.id === lastRequestToYou) with nothing else left -- the PICKED BY YOU panel
  // goes fully non-actionable and, before this fix, nothing ever declared the game over, so the
  // player was just stuck with a greyed-out panel and no explanation. Same "no legal move = you
  // lose" rule the opponent-request effect above already applies to your incoming figure, mirrored
  // here for the outgoing-request side of the turn.
  useEffect(() => {
    if (requester !== 'you' || incomingFigId != null || gameOver) return
    const avail = FIGURES.filter(f => !usedForOpp.has(f.id) && f.id !== lastRequestToYou)
    if (avail.length > 0) return
    logPass('You', t('no figure left to request'), closedYouTotal, 5)
    logGameEnd(t('Opponent wins — you have no figure left that you are allowed to request.'), closedYouTotal, 5)
    setGameOver(t('Opponent wins — you have no figure left that you are allowed to request.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requester, incomingFigId, gameOver, usedForOpp, lastRequestToYou])

  function flipCoin() {
    setCoinState('spinning')
    setResponse(t('Flipping…'))
    window.setTimeout(() => {
      const youFirst = Math.random() < 0.5
      setCoinState('done')
      setRequester(youFirst ? 'opp' : 'you') // "opp requests first" means you get the first incoming figure
      setResponse(t(youFirst ? 'Coin: you enter first — the opponent requests your first figure.' : 'Coin: opponent enters first — pick a figure to request for them.'))
      const startedAt = Date.now()
      pushLog(t('Game started — {date} {time}', { date: logDate(startedAt), time: logTime(startedAt) }))
      setGameStartInfo({ date: logDate(startedAt), time: logTime(startedAt) })
      pushLog(t(youFirst ? 'Coin flip: you go first.' : 'Coin flip: opponent goes first.'))
    }, 5000)
  }

  function submitPlacement() {
    if (!incomingFig || gameOver) return
    // Prefer the actual click order over re-parsing the notation text: click order IS
    // the dot order (point1 = first click; the figure rotates around it — Sergey,
    // 2026-11-18). Only fall back
    // to parsing the typed text when the field wasn't produced by clicking — i.e. it no longer
    // matches what the current clicks would generate, meaning the player edited or pasted a
    // notation by hand (typed notation stays strict: point1 = dots[0], canon).
    const clickedPoints = clickPoints.slice(0, pointsNeeded)
    const clickGeneratedNotation = clickedPoints.length >= pointsNeeded && pointsNeeded > 0
      ? formatNotation(incomingFig.id, clickedPoints, DEV_ROWS)
      : null
    const usingClicks = clickGeneratedNotation != null && notation === clickGeneratedNotation

    // STRICT dot-order canon (Sergey, 2026-11-18): point1 = first click — the figure then
    // rotates around it until the figure's dot2 meets the second click; the mirrored
    // reading is never substituted (it was not chosen). Typed notation is the same canon.
    let cells: ReturnType<typeof computePlacementFromDots>
    if (usingClicks) {
      cells = pointsNeeded === 2
        ? computePlacementFromDots(incomingFig, clickedPoints)
        : computePlacementFromAnchor(incomingFig, rotIdx, clickedPoints[0])
    } else {
      const parsed = parseNotation(notation, DEV_ROWS)
      if ('error' in parsed) { setResponse(t('Invalid: {reason}', { reason: translateEngineText(lang, parsed.error) })); return }
      if (parsed.figureId !== incomingFig.id) {
        setResponse(t('Invalid: {reason}', { reason: t('notation is for figure {id}, but {label} was requested', { id: String(parsed.figureId).padStart(2, '0'), label: incomingFig.label }) }))
        return
      }
      cells = parsed.points.length >= 2
        ? computePlacementFromDots(incomingFig, parsed.points)
        : computePlacementFromAnchor(incomingFig, rotIdx, parsed.points[0])
    }
    // Fair-play approval is single-use and tied to this exact set of cells — resubmitting
    // a *different* placement (even right after an approval) must be checked from scratch.
    const cellsKey = cells ? [...cells].map(([r, c]) => cellKey(r, c)).sort().join('|') : null
    const result = checkPlacement(cells, filledYou, DEV_ROWS, cellsKey != null && pendingFairPlay?.key === cellsKey)
    if (!result.ok) {
      if (result.needsFairPlay) {
        // Sergey, 2026-11-19 (fair-play UX canon): submit alone NEVER fires the request —
        // the offer is already visible at fixation; submitting a >50 % placement without
        // having ordered fair play just echoes the verdict and points at the button.
        const key = cellsKey ?? ''
        setFairPlayOffer({ key, pct: Math.round((result.overhangRatio ?? 0) * 100) })
        setPendingFairPlay(null)
        setResponse(`${t(result.reason ?? '')} — ${t('order fair play to ask the opponent.')}`)
        return
      }
      setPendingFairPlay(null)
      setResponse(t('Invalid: {reason}', { reason: t(result.reason ?? '') }))
      return
    }
    setPendingFairPlay(null)
    const before = filledYou
    const next = new Set(filledYou)
    result.cells!.forEach(([r, c]) => next.add(cellKey(r, c)))
    setFilledYou(next)
    setPiecesYou(prev => [...prev, { id: incomingFig.id, cells: result.cells!, dotIdx: incomingFig.dots }])
    setNotation('')
    setClickPoints([])
    setIncomingFigId(null)
    const deadBefore = computeDeadCells(before, DEV_ROWS)
    const deadAfter = computeDeadCells(next, DEV_ROWS)
    const rowsBefore = closedRows(before, DEV_ROWS, deadBefore)
    const rowsAfter = closedRows(next, DEV_ROWS, deadAfter)
    const colsBefore = closedCols(before, DEV_ROWS, deadBefore)
    const colsAfter = closedCols(next, DEV_ROWS, deadAfter)
    const newlyClosed = [
      ...[...rowsAfter].filter(r => !rowsBefore.has(r)).map(r => t('Row {letter} closed', { letter: rowToLetter(r, DEV_ROWS) })),
      ...[...colsAfter].filter(c => !colsBefore.has(c)).map(c => t('Column {n} closed', { n: c })),
    ]
    const nowClosed = rowsAfter.size + colsAfter.size
    const placedAt = Date.now()
    logPlacement('You', incomingFig, result.cells!, placedAt, placedAt - requestedAtRef.current, newlyClosed, nowClosed, closedOppTotal)
    pendingMatchRef.current = {
      side: 'self',
      fig: incomingFig,
      cells: result.cells!,
      dots: incomingFig.dots.map(i => result.cells![i] as Cell),
      requestedAt: requestedAtRef.current,
      answeredAt: placedAt,
      result: {
        ok: true,
        reason: null,
        overhangPermille: Math.round((result.overhangRatio ?? 0) * 1000),
        fairPlay: pendingFairPlay?.key === cellsKey,
        newDead: deadAfter.size - deadBefore.size,
        sealsExit: !hasReturnPath(next, DEV_ROWS, result.cells!),
      },
    }
    // TO_DO 44d: after placing, the loader must still be able to walk back to the A0 exit
    // under the same ≤3-step rule; if not, the player LOSES — the move itself was legal
    // (44e: the system doesn't second-guess a rules-legal placement), the sealed exit is
    // the player's own doing. Score per Official_Rules end-variant: loser keeps the rows
    // closed so far, winner gets 5.
    if (!hasReturnPath(next, DEV_ROWS, result.cells!)) {
      const msg = t('You lose — this load sealed your way back to the container exit (rule: the loader must be able to return to A0).')
      logGameEnd(msg, closedYouTotal, 5)
      setGameOver(msg)
      return
    }
    if (nowClosed >= 5) { logGameEnd(t('You win — 5 rows/columns closed.'), nowClosed, closedOppTotal); setGameOver(t('You win — 5 rows/columns closed.')); return }
    if (usedForYou.size >= 27 && usedForOpp.size >= 27) {
      const finalMsg = nowClosed === closedOppTotal ? t('Draw — all 27 figures placed, equal rows/columns closed.')
        : nowClosed > closedOppTotal ? t('You win — more rows/columns closed when cargo ran out.') : t('Opponent wins — more rows/columns closed when cargo ran out.')
      logGameEnd(finalMsg, nowClosed, closedOppTotal)
      setGameOver(finalMsg)
      return
    }
    setResponse(t('Placed. Choose a figure to request for the opponent.'))
    setRequester('you')
  }

  /**
   * TO_DO.docx 52 — voluntary surrender on the Dev/Test page.
   * Preconditions: a match is in progress, on the dev variant only.
   * Postconditions: the match ends as an honest loss; the opponent gets 5 closed
   * rows/columns and the player keeps the ones closed so far (44h end variant),
   * with the decision written to both the log and the PDF game report.
   * Invariants: never fires before the coin flip or after the game has ended.
   */
  function concedeMatch() {
    setConcedeConfirm(false)
    if (!isDev || !gameInProgress) return
    const msg = t('You conceded — opponent wins.')
    logPass('You', t('conceded'), closedYouTotal, 5)
    logGameEnd(msg, closedYouTotal, 5)
    setGameOver(msg)
  }

  function resetGame() {
    setFilledYou(new Set()); setFilledOpp(new Set()); setUsedForYou(new Set()); setUsedForOpp(new Set())
    setPiecesYou([]); setPiecesOpp([]); setClickPoints([])
    setDragActive(false); setDragPoint(null)
    setCoinState('idle'); setRequester(null); setIncomingFigId(null)
    setLastRequestToYou(null); setLastRequestToOpp(null); setRotIdx(0); setNotation('')
    setPendingFairPlay(null); setGameOver(null); setConcedeConfirm(false); setLog([])
    setMoveRecords([]); setGameStartInfo(null); setGameEndInfo(null)
    // Task #43: a new game gets fresh canonical records, one per container.
    const freshSelf = freshMatchRecord()
    const freshOpp = freshMatchRecord()
    matchYouRef.current = freshSelf; matchOppRef.current = freshOpp
    setMatchYou(freshSelf); setMatchOpp(freshOpp)
    pendingMatchRef.current = null
    setShowMatchlog(false)
    setDevFileNotice(null)
    setPracticeNotice(null)
    setReview(null)
    loadStartRef.current = { you: null, opp: null } // TO_DO 43: timers restart from zero
    timerAutoOffRef.current = false // the 10-minute rule is available again next game
    setLoadTotals({ you: 0, opp: 0 })
    setFairPlayIn({ approved: 0, declined: 0 }); setFairPlayOut({ approved: 0, declined: 0 })
    setResponse(null)
  }

  const matchSelfVerify = useMemo(() => verifyMatch(matchYou), [matchYou])
  const matchOppVerify = useMemo(() => verifyMatch(matchOpp), [matchOpp])
  const matchlogBundleObject = useMemo(() => ({
    format: 'puzzlestow-match-bundle',
    version: 1,
    supported: matchlogEnabled,
    boardRows: DEV_ROWS,
    self: matchlogEnabled ? matchYou : null,
    opponent: matchlogEnabled ? matchOpp : null,
  }), [matchYou, matchOpp, matchlogEnabled, DEV_ROWS])
  const matchlogBundle = useMemo(() => JSON.stringify(matchlogBundleObject, null, 2), [matchlogBundleObject])

  function downloadMatchlog() {
    const url = URL.createObjectURL(new Blob([matchlogBundle], { type: 'application/json' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'PuzzleStow_Matchlog.json'
    anchor.click()
    URL.revokeObjectURL(url)
  }

  // Dev/Test session file I/O: the bundle already carries both canonical records,
  // so saving/loading it preserves the replayable log and reconstructs both boards.
  function piecesFromRecord(record: MatchRecord): { id: number; cells: Cells; dotIdx: number[] }[] {
    // move.cells is stored sorted, while dots are real coordinates — pieceFromMove maps
    // each dot onto its index in the stored cell list.
    return record.moves.map((m) => {
      const piece = pieceFromMove(m)
      return { id: piece.id, cells: piece.cells, dotIdx: piece.dotIdx }
    })
  }

  function moveRecordsFromRecord(record: MatchRecord, player: 'You' | 'Opponent'): LogMoveRecord[] {
    return record.moves.map((m) => {
      const at = new Date(m.timing.requestedAt)
      const valid = Number.isFinite(at.getTime())
      return {
        player,
        date: valid ? at.toLocaleDateString('ru-RU') : '',
        time: valid ? at.toLocaleTimeString('ru-RU', { hour12: false }) : '',
        spentLabel: `${m.timing.responseMs} ms`,
        figureLabel: `F${String(m.fig).padStart(2, '0')}`,
        notation: m.notation,
        closed: [],
        youScore: 0,
        oppScore: 0,
      }
    })
  }

  async function saveDevSession() {
    if (!matchlogEnabled) return
    try {
      const outcome = await saveJsonToFile(matchlogBundleObject, `puzzlestow-dev-${new Date().toISOString().slice(0, 10)}.json`)
      setDevFileNotice(outcome.status === 'saved' ? `Session saved to ${outcome.fileName ?? 'file'}.` : null)
    } catch (error) {
      setDevFileNotice(`Failed to save: ${error instanceof Error ? error.message : 'unknown error'}`)
    }
  }

  async function loadDevSession() {
    try {
      const outcome = await loadJsonFromFile()
      if (outcome.status !== 'loaded') return
      const raw = outcome.value as Record<string, unknown> | null
      if (!raw || raw.format !== 'puzzlestow-match-bundle' || raw.boardRows !== 11 || !raw.self || !raw.opponent) {
        throw new Error('not a Dev/Test session bundle')
      }
      const self = parseMatch(JSON.stringify(raw.self))
      const opponent = parseMatch(JSON.stringify(raw.opponent))
      if (!verifyMatch(self).ok || !verifyMatch(opponent).ok) throw new Error('session failed verification')
      const selfReplay = replayMatch(self, { structuralOnly: true })
      const opponentReplay = replayMatch(opponent, { structuralOnly: true })

      setFilledYou(new Set(selfReplay.cells)); setFilledOpp(new Set(opponentReplay.cells))
      setUsedForYou(new Set(selfReplay.usedFigures)); setUsedForOpp(new Set(opponentReplay.usedFigures))
      setPiecesYou(piecesFromRecord(self)); setPiecesOpp(piecesFromRecord(opponent))
      matchYouRef.current = self; matchOppRef.current = opponent
      setMatchYou(self); setMatchOpp(opponent)
      pendingMatchRef.current = null
      const records = [...moveRecordsFromRecord(self, 'You'), ...moveRecordsFromRecord(opponent, 'Opponent')]
        .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
      setMoveRecords(records)
      const first = records[0]
      setGameStartInfo(first ? { date: first.date, time: first.time } : null)
      setGameEndInfo(null)
      setGameOver(null); setConcedeConfirm(false); setPendingFairPlay(null)
      setClickPoints([]); setNotation(''); setIncomingFigId(null); setRequester(null)
      setCoinState(records.length > 0 ? 'done' : 'idle')
      setShowMatchlog(true)
      const fileName = outcome.fileName ?? 'file'
      setLog([{ id: ++logIdRef.current, t: Date.now(), text: `Session loaded from ${fileName}.` }])
      setDevFileNotice(`Session loaded from ${fileName}.`)
    } catch (error) {
      setDevFileNotice(`Failed to load: ${error instanceof Error ? error.message : 'unknown error'}`)
    }
  }

  // Practice «Разборы»: save the current self+opponent session as a bundle, load a
  // saved game into read-only review, and fork the live game from the chosen move.
  async function savePracticeSession() {
    if (!matchlogEnabled) return
    try {
      const outcome = await saveJsonToFile(matchlogBundleObject, `puzzlestow-practice-${new Date().toISOString().slice(0, 10)}.json`)
      if (outcome.status === 'cancelled') return
      setPracticeNotice({ text: t('Session saved to {file}.', { file: outcome.fileName ?? '' }), error: false })
    } catch {
      setPracticeNotice({ text: t('Failed to save the session to a file.'), error: true })
    }
  }

  async function loadPracticeReview() {
    try {
      const outcome = await loadTextFromFile()
      if (outcome.status === 'cancelled' || !outcome.text) return
      const records = preparePracticeRecords(parseReviewGameText(outcome.text))
      const timeline = buildReviewTimeline(records.self, records.opponent)
      setReview({ timeline, index: timeline.length, self: records.self, opp: records.opponent, fileName: outcome.fileName ?? '' })
      setPracticeNotice({ text: t('Session loaded from {file}.', { file: outcome.fileName ?? '' }), error: false })
    } catch {
      setPracticeNotice({ text: t('That file is not a valid puzzlestow-match record.'), error: true })
    }
  }

  /** Fork the live practice game from the review cursor: truncate both records to the
   *  prefix, restore the boards and turn, and let the engine answer anew from here. */
  function forkFromReview() {
    if (!review) return
    const { timeline, index, self, opp } = review
    if (!reviewCanContinue(timeline, index, DEV_ROWS)) return
    const state = reviewFrameState(timeline, index)
    const prefix = timeline.slice(0, index)
    const selfCount = prefix.filter((move) => move.side === 'self').length
    const oppCount = prefix.filter((move) => move.side === 'opponent').length
    let nextSelf: MatchRecord
    let nextOpp: MatchRecord
    try {
      nextSelf = truncateRecord(self, selfCount)
      nextOpp = truncateRecord(opp, oppCount)
    } catch {
      setPracticeNotice({ text: t('That file is not a valid puzzlestow-match record.'), error: true })
      return
    }
    setFilledYou(new Set(state.filledYou)); setFilledOpp(new Set(state.filledOpp))
    setPiecesYou(state.piecesYou.map((p) => ({ id: p.id, cells: p.cells, dotIdx: p.dotIdx })))
    setPiecesOpp(state.piecesOpp.map((p) => ({ id: p.id, cells: p.cells, dotIdx: p.dotIdx })))
    setUsedForYou(new Set(state.usedForYou)); setUsedForOpp(new Set(state.usedForOpp))
    setLastRequestToYou(state.lastRequestToYou); setLastRequestToOpp(state.lastRequestToOpp)
    matchYouRef.current = nextSelf; matchOppRef.current = nextOpp
    setMatchYou(nextSelf); setMatchOpp(nextOpp)
    pendingMatchRef.current = null
    setGameOver(null); setConcedeConfirm(false); setPendingFairPlay(null); setFairPlayOffer(null)
    setClickPoints([]); setNotation(''); setIncomingFigId(null); setHoverCell(null); setRotIdx(0)
    if (index === 0) {
      setRequester(null); setCoinState('idle'); setResponse(null)
    } else {
      const nextRequester = state.requester === 'you' ? 'you' : 'opp'
      setRequester(nextRequester); setCoinState('done')
      setResponse(nextRequester === 'you'
        ? t('Placed. Choose a figure to request for the opponent.')
        : t('Waiting for the opponent to request a figure from you…'))
    }
    setMoveRecords([
      ...moveRecordsFromRecord(nextSelf, 'You'),
      ...moveRecordsFromRecord(nextOpp, 'Opponent'),
    ])
    setGameStartInfo(null); setGameEndInfo(null)
    setLog([{ id: ++logIdRef.current, t: Date.now(), text: t('Continuing from move {n}.', { n: String(index) }) }])
    loadStartRef.current = { you: null, opp: null }
    setLoadTotals({ you: 0, opp: 0 })
    timerAutoOffRef.current = false
    requestedAtRef.current = Date.now()
    setFairPlayIn({ approved: 0, declined: 0 }); setFairPlayOut({ approved: 0, declined: 0 })
    setReview(null)
    setPracticeNotice(null)
  }

  const reviewCanFork = useMemo(
    () => (review ? reviewCanContinue(review.timeline, review.index, DEV_ROWS) : false),
    [review, DEV_ROWS],
  )

  const hoverLogEntry = hoverLogId === null ? null : log.find((e) => e.id === hoverLogId) ?? null

  return (
    <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }}>
      {isDev ? (
        <div style={{ background: `${C.red}18`, borderBottom: `1px solid ${C.red}40` }} className="px-4 md:px-6 py-2 text-center">
          <span style={{ color: C.red, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.06em' }}>
            {t('DEV / TEST ENVIRONMENT — local engine only, not the production server (TO_DO.docx items 6-8)')}
          </span>
        </div>
      ) : (
        // Honest labeling (hard constraint): the play/practice page never poses as a
        // rated server match — play says "engine match", practice says self-training.
        <div style={{ background: `${C.steel}14`, borderBottom: `1px solid ${C.steel}30` }} className={`px-4 md:px-6 ${compact ? 'py-1' : 'py-2'} text-center`}>
          <span style={{ color: C.steel, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.06em' }}>
            {t(isRated
              ? 'RATED MATCHES — played against real people; matches are scheduled by the server and affect your Lodar qualification.'
              : 'ENGINE MATCH — UNRATED — built-in opponent on the local rules engine; server matches arrive with the multiplayer milestone.')}
          </span>
        </div>
      )}

      {review ? (
        <ReviewView
          session={review}
          onIndex={(index) => setReview((current) => (current ? { ...current, index } : current))}
          onClose={() => setReview(null)}
          onContinue={forkFromReview}
          canContinue={reviewCanFork}
          continueHint={reviewCanFork ? null : t(review.timeline.length === 0 ? 'The loaded game has no moves.' : 'The game already ended at this move.')}
          youIdentity={youIdentity}
          opponentIdentity={isDev ? botIdentity : undefined}
        />
      ) : (
        <>
      {/* Sergey, 2026-11-20: three vertical blocks — Я (your container + its panels),
          Соперник (opponent container + its panels), then the LOG below. Inside a block
          every panel stretches to the block's common top and bottom edges. */}
      <div className={`max-w-7xl mx-auto px-4 flex flex-col ${compact ? 'py-2 gap-2' : 'py-5 gap-5'}`}>
          {gameOver && (
            <div style={{ border: `1px solid ${C.green}60`, background: `${C.green}18`, color: C.deck }} className="p-4 flex items-center justify-between gap-3">
              <span style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: 13 }}>{gameOver}</span>
              <button onClick={resetGame} style={{ background: C.green, color: C.graphite, fontWeight: 700, fontSize: 12, padding: '6px 12px' }}>{t('New game')}</button>
            </div>
          )}

          {/* Block Я: your container, the bank that feeds it (the opponent draws from it
              to fill YOUR container — "where to pick from" reads left-to-right), and its
              panels: qualification (frozen mid-game), then the incoming cargo. */}
          <div className={`grid lg:grid-cols-[1fr_260px_340px] ${compact ? 'gap-2' : 'gap-5'} items-stretch`}>
            <div style={{ border: `1px solid ${C.cyan}30`, background: C.graphite2 }} className={`${compact ? 'p-2' : 'p-4'} flex-1 min-w-0`}>
              {/* Sergey, 2026-12-02: the row-count / "click point 1 then point 2" header
                  is gone — the score panel and the board already show what is closed,
                  and the move mechanics were learned in the tutorial. Only the live
                  clear/error controls remain, and only while they are relevant. */}
              <div className={`flex ${compact ? 'gap-2' : 'gap-3'} items-start`}>
                <div ref={yourBoardRef} data-testid="devtest-your-board" className="overflow-x-auto ps-board-wrap">
                  <ContainerGrid filledCells={filledYou} closedRows={closedYou} closedCols={closedYouCols} deadCells={deadYou} cellSize={compact ? 20 : 24} rows={DEV_ROWS} showJKSeparator
                    onCellHover={incomingFig && !gameOver ? (r, c) => setHoverCell({ r, c }) : undefined}
                    onCellLeave={() => setHoverCell(null)}
                    pieces={piecesYou}
                    highlightPiece={hoverLogEntry?.side === 'you' && hoverLogEntry.cells ? { cells: hoverLogEntry.cells } : undefined}
                    onCellClick={incomingFig && !gameOver ? handleYourContainerClick : undefined}
                    ghostCells={ghostCells} ghostValid={ghostValid} markCells={clickPoints} />
                </div>
                <ScorePanel myClosed={displayYouScore} oppClosed={displayOppScore} breakdown={`${closedYou.size}R · ${closedYouCols.size}C`} color={C.cyan} identity={youIdentity} testId="score-you" />
                {!isRated && (
                  <div className="flex flex-col gap-1 shrink-0">
                    {/* Sergey, 2026-12-02: the switch lives where its timer lives —
                        beside the clock in the player's own container block. */}
                    <button type="button" role="switch" aria-checked={playerTimerOn}
                      onClick={() => setPlayerTimerOn(on => !on)}
                      disabled={gameInProgress}
                      title={t('Off by default. Turn on before the coin flip. Turns itself off after 10 minutes on one move.')}
                      style={{ background: playerTimerOn ? C.green : C.graphite, border: `1px solid ${playerTimerOn ? C.green : C.steelDim}`, color: playerTimerOn ? C.graphite : C.steel, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, fontWeight: 700, padding: '3px 8px', opacity: gameInProgress ? 0.5 : 1 }}>
                      {t('PLAYER TIMER')} {playerTimerOn ? t('ON') : t('OFF')}
                    </button>
                    {showPlayerTimer && (
                      <TimerStrip color={C.cyan} startedAt={loadStartRef.current.you} totalMs={loadTotals.you} now={Date.now()} runningHint={t('request received — running until you send yours')} />
                    )}
                  </div>
                )}
              </div>
              <LoadLine ids={piecesYou.map((piece) => piece.id)} testId="devtest-your-loads" />
              {((clickPoints.length > 0 && incomingFig && !gameOver) || ghostOutOfBoundsMessage) && (
                <div className="flex items-center gap-2" style={{ minHeight: 14, marginTop: 4 }}>
                  {clickPoints.length > 0 && incomingFig && !gameOver && (
                    <button onClick={() => setClickPoints([])} style={{ color: C.red, fontSize: 10, textDecoration: 'underline' }}>{t('clear')}</button>
                  )}
                  {ghostOutOfBoundsMessage && <span style={{ color: C.red, fontSize: 10 }}>— {t(ghostOutOfBoundsMessage)}</span>}
                </div>
              )}
            </div>

            <FigureBankPanel
              title={t('PICKED BY OPPONENT — view only, your 27')}
              panelColor={C.steelDim} itemColor={C.steel} compact={compact}
              getStatus={fig => ({
                used: usedForYou.has(fig.id), actionable: true,
                hint: usedForYou.has(fig.id) ? t('(already placed in your container)') : t('(still available for the opponent to assign you)'),
              })} />
            <div className={`flex flex-col ${compact ? 'gap-2' : 'gap-5'} h-full min-w-0`}>
                <div style={{ border: `1px solid ${C.steel}40`, background: C.graphite2 }} className={compact ? 'p-2' : 'p-5'}>
                  <p style={{ color: C.steel, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: 10 }}>{t('QUALIFICATION (TEST)')}</p>
                  <select value={qualTierId} onChange={e => { setQualTierId(Number(e.target.value)); resetGame() }} disabled={isDev ? gameInProgress : true}
                    title={isDev
                      ? (gameInProgress ? t('Qualification is frozen while a game is in progress.') : undefined)
                      : t('Fixed for this mode — qualification plays out on the server in rated matches.')}
                    style={{ width: '100%', background: C.graphite, border: `1px solid ${C.steel}`, color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13, padding: '8px 10px', opacity: (isDev ? gameInProgress : true) ? 0.5 : 1 }}>
                    {TIERS.map(tier => (
                      <option key={tier.id} value={tier.id}>{tier.name} — {tier.id === 1 ? t('15×11 (training)') : t('15×10 (competitive)')}</option>
                    ))}
                  </select>
                </div>


              {/* Sergey, 2026-11-20: INCOMING CARGO is the work panel — it sits opposite
                  YOUR CONTAINER, so the figure to load and the container to load it into
                  are one glance apart. */}
              <div style={{ border: `1px solid ${C.cyan}40`, background: C.graphite2 }} className={`${compact ? 'p-2' : 'p-5'} flex-1 flex flex-col`}>
                <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: 12 }}>{t('INCOMING CARGO')}</p>
                {isDev && (
                  <div className="mb-3" data-testid="devtest-dragdrop-panel">
                    <button type="button" role="switch" aria-checked={dragDropEnabled}
                      onClick={() => { setDragDropEnabled(on => !on); setDragActive(false); setDragPoint(null) }}
                      data-testid="devtest-dragdrop-toggle"
                      title={t('Optional placement shortcut; click-to-place and notation remain the primary way to learn the rules.')}
                      style={{ background: dragDropEnabled ? C.cyan : C.graphite, border: `1px solid ${dragDropEnabled ? C.cyan : C.steelDim}`, color: dragDropEnabled ? C.graphite : C.steel, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, fontWeight: 700, padding: '3px 8px' }}>
                      {t('DRAG & DROP')} {dragDropEnabled ? t('ON') : t('OFF')}
                    </button>
                    <p style={{ color: C.steelDim, fontSize: 10, lineHeight: 1.4, marginTop: 4 }}>
                      {dragDropEnabled
                        ? t('Drag the figure into your container: its red dot lands on the cell under the pointer. Rotate with the buttons.')
                        : t('Optional future placement mode. Click-to-place and notation stay primary while learning the loading rules.')}
                    </p>
                  </div>
                )}
                {incomingFig ? (
                  <>
                    <div data-testid="devtest-drag-source" onPointerDown={isDev && dragDropEnabled ? startFigureDrag : undefined}
                      style={{
                        background: C.graphite, border: `1px solid ${C.cyan}${dragActive ? '80' : '22'}`, padding: 14,
                        cursor: isDev && dragDropEnabled ? (dragActive ? 'grabbing' : 'grab') : 'default',
                        touchAction: isDev && dragDropEnabled ? 'none' : undefined, userSelect: 'none',
                      }} className="flex items-center justify-center mb-4">
                      <FigurePreview cells={orientations[rotIdx % orientations.length] ?? incomingFig.cells} cardSize={90} color={C.cyan} cellPx={16} dots={incomingFig.dots} showNumber={false} />
                    </div>
                    <FirstDotHint style={{ marginTop: -8, marginBottom: 12 }} />
                    <p style={{ color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13, marginBottom: 10 }}>{incomingFig.label} — {incomingFig.name}</p>
                    {(incomingFig.dots.length < 2 || (isDev && dragDropEnabled)) && (
                      <div className="flex gap-2 mb-3">
                        {orientations.map((_, i) => (
                          <button key={i} onClick={() => setRotIdx(i)}
                            style={{ border: `1px solid ${rotIdx % orientations.length === i ? C.cyan : C.steelDim + '50'}`, background: rotIdx % orientations.length === i ? `${C.cyan}18` : 'transparent', color: rotIdx % orientations.length === i ? C.cyan : C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, padding: '4px 10px' }}>{i * 90}°</button>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p style={{ color: C.steelDim, fontSize: 12 }}>{t('Nothing requested yet.')}</p>
                )}
                <p style={{ color: C.steelDim, fontSize: 11, marginBottom: 8 }}>{t('Request notation, e.g. {ex}:', { ex: '07B9C10' })}</p>
                <div className="flex gap-2 mb-2">
                  <input value={notation} onChange={e => setNotation(e.target.value)} disabled={!incomingFig || !!gameOver}
                    placeholder={t('figure id + point(s)')}
                    style={{ background: C.graphite, border: `1px solid ${C.blue}`, color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13, padding: '8px 10px', flex: 1, minWidth: 0, outline: 'none', opacity: incomingFig ? 1 : 0.4 }} />
                  <button onClick={submitPlacement} disabled={!incomingFig || !notation || !!gameOver}
                    style={{ background: C.cyan, color: C.graphite, fontWeight: 700, fontSize: 12, padding: '8px 14px', flexShrink: 0, opacity: incomingFig && notation && !gameOver ? 1 : 0.4 }}>SUBMIT</button>
                </div>
                {fairPlayOffer && (
                  <div className="flex items-center gap-3 mb-2">
                    <span style={{ color: C.red, fontFamily: "'JetBrains Mono',monospace", fontSize: 12 }}>{t('{pct}% unsupported', { pct: fairPlayOffer.pct })}</span>
                    <button onClick={orderFairPlay} disabled={!!gameOver}
                      style={{ background: C.red, color: '#FFFFFF', fontWeight: 700, fontSize: 12, padding: '8px 14px', opacity: gameOver ? 0.4 : 1 }}>
                      {t('Order fair play')}
                    </button>
                  </div>
                )}
                <p style={{ color: C.steelDim, fontSize: 11, marginBottom: 4 }}>{t('Response:')}</p>
                <input value={responseText} disabled readOnly
                  style={{ width: '100%', background: C.graphite, border: `1px solid ${responseIsError ? C.red : C.steelDim}40`, color: responseIsError ? C.red : C.steel, fontFamily: "'JetBrains Mono',monospace", fontSize: 12, padding: '8px 10px' }} />
              </div>
            </div>
          </div>

          {/* Block Соперник: the opponent's container, the bank you request from, and
              its panels: who enters first, then difficulty (frozen mid-game). */}
          <div className={`grid lg:grid-cols-[1fr_260px_340px] ${compact ? 'gap-2' : 'gap-5'} items-stretch`}>
            <div style={{ border: `1px solid ${C.steelDim}25`, background: C.graphite2 }} className={`${compact ? 'p-2' : 'p-4'} flex-1 min-w-0 flex flex-col`}>
              <div className="flex items-center justify-between flex-wrap gap-3">
                <span style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{t('OPPONENT CONTAINER — {n} closed · {diff}', { n: displayOppScore, diff: t(difficulty.charAt(0).toUpperCase() + difficulty.slice(1)) })}</span>
              </div>
              <div className={`flex ${compact ? 'gap-2' : 'gap-3'} items-start`}>
                <div className="overflow-x-auto ps-board-wrap">
                  <ContainerGrid filledCells={filledOpp} closedRows={closedOpp} closedCols={closedOppCols} deadCells={deadOpp} cellSize={compact ? 16 : 18} rows={DEV_ROWS} showJKSeparator pieces={piecesOpp}
                    highlightPiece={hoverLogEntry?.side === 'opp' && hoverLogEntry.cells ? { cells: hoverLogEntry.cells } : undefined} />
                </div>
                <ScorePanel myClosed={displayOppScore} oppClosed={displayYouScore} breakdown={`${closedOpp.size}R · ${closedOppCols.size}C`} color={C.steelDim} identity={isDev ? botIdentity : undefined} testId="score-opponent" />
                {showEngineTimer && (
                  <TimerStrip color={C.steel} startedAt={loadStartRef.current.opp} totalMs={loadTotals.opp} now={Date.now()} runningHint={t('request received — running until they send theirs')} />
                )}
              </div>
              <LoadLine ids={piecesOpp.map((piece) => piece.id)} testId="devtest-opponent-loads" />
            </div>

            <div className="flex flex-col gap-2 min-w-0">
              <p style={{ color: C.steelDim, fontSize: 11, lineHeight: 1.5 }}>
                {t('The figure your opponent just requested from you is greyed out here: the last request may not be repeated.')}
              </p>
              <FigureBankPanel
                title={`${t('PICKED BY YOU — your own 27')}${requester === 'you' && !gameOver && !incomingFig ? t(' — click one to choose') : ''}`}
                panelColor={C.blue} itemColor={C.cyan} onSelect={requestForOpp} compact={compact}
                getStatus={fig => {
                  const used = usedForOpp.has(fig.id)
                  const actionable = requester === 'you' && !gameOver && !incomingFig && !used && fig.id !== lastRequestToYou
                  const hint = used ? t('(already requested for the opponent)') : fig.id === lastRequestToYou ? t('(repeat-request blocked)') : !actionable ? t('(not your turn to request)') : ''
                  return { used, actionable, hint }
                }} />
            </div>
            <div className={`flex flex-col ${compact ? 'gap-2' : 'gap-5'} h-full min-w-0`}>
              <div style={{ border: `1px solid ${C.cyan}40`, background: C.graphite2 }} className={`${compact ? 'p-2' : 'p-5'}${isDev ? '' : ' flex-1'}`}>
                <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: 10 }}>{t('WHO ENTERS FIRST')}</p>
                <button onClick={flipCoin} disabled={coinState === 'spinning' || requester != null || isRated}
                  style={{ width: '100%', background: coinState === 'spinning' ? C.steelDim : C.cyan, color: C.graphite, fontWeight: 700, fontSize: 13, padding: '10px', opacity: requester != null ? 0.4 : 1 }}
                  className={coinState === 'spinning' ? 'animate-pulse' : ''}>
                  {coinState === 'spinning' ? t('Flipping… (5s)') : requester != null ? t('Flipped') : t('Flip the coin')}
                </button>
                {isDev && (
                  <button type="button" onClick={() => setConcedeConfirm(true)} disabled={!gameInProgress}
                    title={t('Ends the match as a loss; the opponent gets 5 closed rows/columns.')}
                    style={{ width: '100%', marginTop: 8, background: 'transparent', border: `1px solid ${C.red}70`, color: C.red, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, padding: '8px 10px', opacity: gameInProgress ? 1 : 0.4 }}>
                    {t('Concede defeat')}
                  </button>
                )}
              </div>

              <div style={{ border: `1px solid ${C.blue}40`, background: C.graphite2 }} className={`${compact ? 'p-2' : 'p-5'} flex-1`}>
                <p style={{ color: C.blue, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: 10 }}>{t('OPPONENT DIFFICULTY')}</p>
                  <select value={difficulty} onChange={e => setDifficulty(e.target.value as Difficulty)} disabled={variant === 'rated' || gameInProgress}
                    title={variant === 'rated'
                      ? t('Fixed for this mode.')
                      : gameInProgress ? t('Difficulty is frozen while a game is in progress.') : undefined}
                    style={{ width: '100%', background: C.graphite, border: `1px solid ${C.blue}`, color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13, padding: '8px 10px', opacity: (variant === 'rated' || gameInProgress) ? 0.5 : 1 }}>
                  <option value="easy">{t('Easy (~15% target win rate)')}</option>
                  <option value="medium">{t('Medium (~30% target win rate)')}</option>
                  <option value="hard">{t('Hard (~55% target win rate)')}</option>
                </select>
              </div>
            </div>
          </div>
        </div>

      {/* LOG lives below the two-column grid, not inside the right-hand column: it's the
          one box that keeps growing as the game goes on, so it can no longer be the thing
          the OPPONENT CONTAINER row stretches to match (that was INCOMING CARGO, the last
          stable-sized box up there) — it gets a capped height with its own scroll instead,
          so neither it nor the layout above it grows no matter how long the log gets. */}
      <div className={`max-w-7xl mx-auto px-4 ${compact ? 'pb-2' : 'pb-5'}`}>
        <div style={{ border: `1px solid ${C.steelDim}25`, background: C.graphite2 }} className={compact ? 'p-2' : 'p-5'}>
          <div className="flex items-center justify-between mb-2 gap-3 flex-wrap">
            <p style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{t('LOG')}</p>
            <div className="flex items-center gap-4 flex-wrap">
              <span style={{ color: C.steel, fontFamily: "'JetBrains Mono',monospace", fontSize: 10 }} title={t('Fair-play requests (TO_DO 44c): IN = received from the opponent, OUT = sent by you — approved/declined per the game protocol')}>
                {t('FAIR PLAY — IN {a}✓/{b}✗ · OUT {c}✓/{d}✗', { a: fairPlayIn.approved, b: fairPlayIn.declined, c: fairPlayOut.approved, d: fairPlayOut.declined })}
              </span>
              {isDev && (
                <span data-testid="devtest-matchlog" className="flex items-center gap-3 flex-wrap">
                  <span style={{ color: (matchSelfVerify.ok && matchOppVerify.ok) ? C.green : C.red, fontFamily: "'JetBrains Mono',monospace", fontSize: 10 }}>
                    {matchlogEnabled
                      ? t('MATCHLOG — self {a} · opponent {b} · {state}', { a: matchYou.moves.length, b: matchOpp.moves.length, state: (matchSelfVerify.ok && matchOppVerify.ok) ? '✓' : '✗' })
                      : t('Matchlog disabled — format v1 supports 15×11 only.')}
                  </span>
                  <button onClick={() => setShowMatchlog(s => !s)} disabled={!matchlogEnabled}
                    style={{ color: matchlogEnabled ? C.cyan : C.steelDim, fontSize: 10, fontFamily: "'JetBrains Mono',monospace", textDecoration: 'underline', opacity: matchlogEnabled ? 1 : 0.4 }}>
                    {showMatchlog ? t('hide matchlog JSON') : t('show matchlog JSON')}
                  </button>
                  <button onClick={downloadMatchlog} disabled={!matchlogEnabled}
                    style={{ color: matchlogEnabled ? C.cyan : C.steelDim, fontSize: 10, fontFamily: "'JetBrains Mono',monospace", textDecoration: 'underline', opacity: matchlogEnabled ? 1 : 0.4 }}>
                    {t('Export matchlog (JSON)')}
                  </button>
                  <button onClick={saveDevSession} disabled={!matchlogEnabled} data-testid="devtest-save-session"
                    style={{ color: matchlogEnabled ? C.cyan : C.steelDim, fontSize: 10, fontFamily: "'JetBrains Mono',monospace", textDecoration: 'underline', opacity: matchlogEnabled ? 1 : 0.4 }}>
                    Save session to file…
                  </button>
                  <button onClick={loadDevSession} data-testid="devtest-load-session"
                    style={{ color: C.cyan, fontSize: 10, fontFamily: "'JetBrains Mono',monospace", textDecoration: 'underline' }}>
                    Load session from file…
                  </button>
                </span>
              )}
              {variant === 'practice' && (
                <span data-testid="practice-matchlog" className="flex items-center gap-3 flex-wrap">
                  {matchlogEnabled ? (
                    <>
                      <button onClick={savePracticeSession} data-testid="practice-save-session"
                        style={{ color: C.cyan, fontSize: 10, fontFamily: "'JetBrains Mono',monospace", textDecoration: 'underline' }}>
                        {t('Save session to file…')}
                      </button>
                      <button onClick={loadPracticeReview} data-testid="practice-load-session"
                        style={{ color: C.cyan, fontSize: 10, fontFamily: "'JetBrains Mono',monospace", textDecoration: 'underline' }}>
                        {t('Load game for review…')}
                      </button>
                    </>
                  ) : (
                    <span style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 10 }}>
                      {t('Matchlog disabled — format v1 supports 15×11 only.')}
                    </span>
                  )}
                  {practiceNotice && (
                    <span data-testid="practice-file-notice" style={{ color: practiceNotice.error ? C.red : C.cyan, fontSize: 10 }}>
                      {practiceNotice.text}
                    </span>
                  )}
                </span>
              )}
              <button onClick={exportGameReportPdf} disabled={!moveRecords.length}
                style={{ color: moveRecords.length ? C.cyan : C.steelDim, fontSize: 10, fontFamily: "'JetBrains Mono',monospace", textDecoration: 'underline', opacity: moveRecords.length ? 1 : 0.4, cursor: moveRecords.length ? 'pointer' : 'default' }}>
                {t('Export (PDF)')}
              </button>
              {isDev && (
                <button onClick={() => setShowInternals(s => !s)} style={{ color: C.steelDim, fontSize: 10, fontFamily: "'JetBrains Mono',monospace", textDecoration: 'underline' }}>
                  {showInternals ? t('hide engine internals') : t('show engine internals')}
                </button>
              )}
            </div>
          </div>
          {/* Sergey, 2026-12-03: in Practice the log used to grow up to 256px and push
              the whole page into a scroll even though both containers already fit.
              Keep a slim scrolling strip there; Dev/Test keeps the full log. */}
          <div className={`${compact ? 'max-h-16' : 'max-h-64'} overflow-y-auto pr-1`}>
            {log.map(entry => (
              <div key={entry.id} data-testid={`log-entry-${entry.id}`}
                onMouseEnter={() => setHoverLogId(entry.id)}
                onMouseLeave={() => setHoverLogId(null)}
                style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginBottom: 6, background: hoverLogId === entry.id ? `${C.cyan}10` : 'transparent' }}>
                <span style={{ width: 3, alignSelf: 'stretch', background: logColor(entry.text), flexShrink: 0 }} />
                <span style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 9, flexShrink: 0 }}>
                  {new Date(entry.t).toLocaleTimeString([], { hour12: false })}
                </span>
                <span style={{ color: C.steel, fontSize: 11 }}>{entry.text}</span>
              </div>
            ))}
          </div>
          {isDev && showMatchlog && matchlogEnabled && (
            <pre data-testid="matchlog-json" style={{ color: C.steelDim, fontSize: 10, marginTop: 8, whiteSpace: 'pre-wrap', borderTop: `1px solid ${C.steelDim}25`, paddingTop: 8, maxHeight: 200, overflowY: 'auto' }}>{matchlogBundle}</pre>
          )}
          {isDev && devFileNotice && (
            <p data-testid="devtest-file-notice" style={{ color: /^Failed/.test(devFileNotice) ? C.red : C.cyan, fontSize: 10, marginTop: 8 }}>
              {devFileNotice}
            </p>
          )}
          {isDev && showInternals && (
            <pre style={{ color: C.steelDim, fontSize: 10, marginTop: 8, whiteSpace: 'pre-wrap', borderTop: `1px solid ${C.steelDim}25`, paddingTop: 8 }}>
{JSON.stringify({ difficulty: engine.difficulty, targetWinRate: engine.targetWinRate, usedForYou: [...usedForYou], usedForOpp: [...usedForOpp], lastRequestToYou, lastRequestToOpp, requester }, null, 2)}
            </pre>
          )}
        </div>
      </div>
        </>
      )}

      {dragActive && dragPoint && incomingFig && (
        <div data-testid="devtest-drag-ghost" aria-hidden="true"
          style={{ position: 'fixed', left: dragPoint.x + 12, top: dragPoint.y + 12, pointerEvents: 'none', zIndex: 60, opacity: 0.85 }}>
          <FigurePreview cells={orientations[rotIdx % orientations.length] ?? incomingFig.cells} cardSize={64} color={C.cyan} cellPx={14} dots={incomingFig.dots} showNumber={false} />
        </div>
      )}

      {concedeConfirm && (
        <div role="dialog" aria-modal="true" aria-label={t('CONCEDE MATCH')}
          style={{ position: 'fixed', inset: 0, background: `${C.graphite}cc`, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ background: C.graphite2, border: `1px solid ${C.red}70`, padding: '28px 32px', maxWidth: 420, textAlign: 'center', boxShadow: `0 8px 32px ${C.graphite}c0` }}>
            <p style={{ color: C.red, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, letterSpacing: '0.14em', marginBottom: 12 }}>{t('CONCEDE MATCH')}</p>
            <p style={{ color: C.deck, fontSize: 15, lineHeight: 1.6, marginBottom: 20 }}>{t('Concede defeat? The opponent wins and the game ends.')}</p>
            <div className="flex gap-3 justify-center">
              <button onClick={() => setConcedeConfirm(false)}
                style={{ background: C.cyan, color: C.graphite, fontWeight: 600, fontSize: 13, padding: '10px 20px', border: 'none', cursor: 'pointer' }}>
                {t('Keep playing')}
              </button>
              <button onClick={concedeMatch}
                style={{ color: C.red, border: `1px solid ${C.red}60`, background: 'transparent', fontSize: 13, padding: '10px 20px', cursor: 'pointer' }}>
                {t('Concede defeat')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
