import { cellKey, formatNotation, computePlacementFromDots, computePlacementFromAnchor, checkPlacement, parseNotation, computeDeadCells, rowToLetter } from '../engine/rules'
import { type Cells, FIGURES, type Figure } from '../lib/figures'
import { type MatchRecord, migrate as migrateMatch, pieceFromMove, createMatch, appendMove, saveRecordToFile, loadTextFromFile, prepareSandboxRecord, parseReviewGameText } from '../lib/matchlog'
import { type Page } from '../lib/page'
import { useLang } from '../lib/I18nContext'
import { RULE_OVERVIEW_PANELS, translateEngineText } from '../lib/i18n'
import { useState, useRef, useEffect, useMemo } from 'react'
import { RuleHighlightsLegend } from '../components/RuleHighlights'
import { mergeHighlights, supportHL, stepsHL, overhangHL, returnPathHL } from '../lib/ruleHighlights'
import { C } from '../lib/palette'
import { getOrientations } from '../lib/figureGeometry'
import { ContainerGrid, BoardMessage, FigurePreview, FirstDotHint, FigureBankPanel } from '../components/GameBoard'
import { awardNoviceBadge } from '../lib/noviceBadge'

// ── Sandbox Page (logged-in, real) ────────────────────────────────────────────
// Sergey, 2026-09-08: UC-05 (onboarding tutorial) + UC-07 (free sandbox) combined into
// one flow -- a short guided tutorial first, then free placement with the same engine
// DevTestPage uses (rules.ts, client-side only -- Sergey: "клиентский скрипт, не будем
// сервер грузить"). No opponent, no scoring, no 27-figure pool limit: this is meant for
// repeatable experimentation, so every figure stays pickable any number of times.
//
// Sergey, 2026-09-09: tutorial substantially expanded from 4 steps to 10 (+ completion)
// per his own 8-point spec -- see claude/PuzzleStow_Sandbox_Tutorial_Improvement_Scenario_v2.md
// in the project for the full documented scenario and approval trail. Steps 0-2 are the
// original tutorial, unchanged. Steps 3-9 are new: a static 4-rule overview, F15 placed by
// clicked points then by typed notation, a 7-figure "shipments" practice round (5 core +
// 2 bonus, dead-cell tally), a step-climbing exercise, a fair-play walkthrough covering both
// outcomes, and a strategy-tips screen -- before the rewritten completion screen.

// Sequence for Step 6 (SHIPMENTS): core 5 + a 2-figure bonus pack, chosen by Sergey
// (2026-09-09) specifically because they're noticeably harder than a beginner set --
// verified solvable with 0 new dead cells end-to-end via a scratch simulation against
// the real engine (_to_delete/find_seq.ts) before shipping, not hand-waved.
const SHIPMENT_FIGS = [8, 17, 9, 11, 27, 13, 23]

const SHIPMENT_CORE_COUNT = 5

// Step 8 (CLIMBING, AND CAREFULLY DESCENDING, A TALL STEP) starting position, redesigned
// 2026-09-10 per Sergey's playtest feedback: F4 stood vertically in the MIDDLE of the
// container (column 7), floor to height 4 -- a step 4x1 on BOTH sides of the wall, not
// just near the entrance. Verified against the real engine (find_step8_v2.ts): the right
// side (columns 8-14) starts fully unreachable; raising column 6 to height >=1 (any
// figure that touches its floor cell) bridges reachability into the open run directly
// above the wall, from which a Mono placed on top of the wall (0% overhang) or an F05
// resting 1 cell on the wall-top with 4 hanging over open air (80% overhang, needs the
// same fair-play "Place again to confirm" flow used elsewhere) both work, 0 new dead
// cells either way.
const STEP_CLIMB_WALL_COL = 7

function stepClimbInitialFilled(rows: number): Set<string> {
  const s = new Set<string>()
  for (let r = rows - 4; r <= rows - 1; r++) s.add(cellKey(r, STEP_CLIMB_WALL_COL))
  return s
}

// ── Free sandbox session (#38) ─────────────────────────────────────────────────
// One frame per replayable move. The MatchRecord in each frame is a complete,
// finalized `full` record, so undo/history navigation never leaves a stale log.
type FreePiece = { id: number; cells: Cells; dotIdx: number[] }

type FreeFrame = {
  seq: number
  filled: Set<string>
  pieces: FreePiece[]
  record: MatchRecord
  notation: string
  figLabel: string
}

function emptyFreeFrame(record: MatchRecord): FreeFrame {
  return { seq: 0, filled: new Set(), pieces: [], record, notation: '', figLabel: '' }
}

function framesFromMatchRecord(record: MatchRecord): FreeFrame[] {
  const frames: FreeFrame[] = [emptyFreeFrame(migrateMatch({ ...record, moves: [] }))]
  let cells: Set<string>
  const pieces: FreePiece[] = []
  for (const move of record.moves) {
    cells = new Set(move.snapshotAfter)
    const fig = FIGURES.find((candidate) => candidate.id === move.fig)
    const piece = pieceFromMove(move)
    pieces.push({ id: piece.id, cells: piece.cells, dotIdx: piece.dotIdx })
    frames.push({
      seq: move.seq,
      filled: cells,
      pieces: [...pieces],
      record: migrateMatch({ ...record, moves: record.moves.slice(0, move.seq) }),
      notation: move.notation,
      figLabel: fig ? `${fig.label} — ${fig.name}` : `F${String(move.fig).padStart(2, '0')}`,
    })
  }
  return frames
}

/** Render the tutorial and untimed free placement. */
export function SandboxPage({ userId, setPage, hasBadge, onBadgeEarned }: { userId?: string | null; setPage: (p: Page) => void; hasBadge: boolean; onBadgeEarned?: () => void }) {
  const ROWS = 11
  const TOTAL_TUT_STEPS = 10 // content steps 0..9; 10 = completion
  const { lang, t } = useLang()
  // Rule-overview texts (Step 3) come from the per-language content table; the four
  // engine-driven demos are ordered identically (support, steps, overhang, return path).
  const overviewPanels = RULE_OVERVIEW_PANELS[lang]

  // Sergey, 2026-12-03: the badge means the tutorial is already done — reopening
  // the Sandbox must land in free placement, not replay lesson 1 from the top.
  // The tutorial stays reachable through "Restart tutorial" in the free toolbar.
  const [mode, setMode] = useState<'tutorial' | 'free'>(hasBadge ? 'free' : 'tutorial')
  const [tutStep, setTutStep] = useState(0)

  const [filled, setFilled] = useState<Set<string>>(new Set())
  const [pieces, setPieces] = useState<{ id: number; cells: Cells; dotIdx: number[] }[]>([])
  const [selectedFigId, setSelectedFigId] = useState<number | null>(null)
  const [rotIdx, setRotIdx] = useState(0)
  const [clickPoints, setClickPoints] = useState<{ r: number; c: number }[]>([])
  const [hoverCell, setHoverCell] = useState<{ r: number; c: number } | null>(null)
  const [notation, setNotation] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  // File save/load confirmations are not errors — they render in the toolbar in cyan.
  const [fileNotice, setFileNotice] = useState<string | null>(null)
  const [pendingFairPlay, setPendingFairPlay] = useState<{ key: string } | null>(null)
  const [lastPlacement, setLastPlacement] = useState<{ notation: string; figLabel: string } | null>(null)
  const [ruleToggles, setRuleToggles] = useState({ support: false, steps: false, overhang: false, returnPath: false })

  // Free session (#38): the frames are the single source of truth; `filled`/`pieces`
  // below are the rendering projection of the currently selected frame.
  const [freeFrames, setFreeFrames] = useState<FreeFrame[]>(() => [emptyFreeFrame(createMatch({ mode: 'sandbox' }))])
  const [freeIndex, setFreeIndex] = useState(0)
  // Hovering a move in the history highlights that figure in the container.
  const [hoverHistoryIndex, setHoverHistoryIndex] = useState<number | null>(null)
  const hoverHistoryFrame = hoverHistoryIndex === null ? null : freeFrames[hoverHistoryIndex] ?? null
  const freeRequestedAtRef = useRef<number | null>(null)
  const currentRecord = freeFrames[freeIndex]?.record ?? freeFrames[0].record
  const usedFreeFigures = new Set(currentRecord.moves.map((move) => move.fig))
  // Sergey, 2026-12-04: the Sandbox is a game container, not a palette — one set of
  // 27 figures, each placed exactly once, so the bank can never offer a second copy.
  const freeRemaining = FIGURES.length - usedFreeFigures.size

  // -- state for the expanded tutorial (steps 3-9, added 2026-09-09) --
  const [rulesPanelIdx, setRulesPanelIdx] = useState(0) // Step 3's 4-panel sub-carousel
  const [deadCellAdvisory, setDeadCellAdvisory] = useState<number | null>(null) // Steps 4/5/6/7
  const [notationInput, setNotationInput] = useState('')
  const [notationInputError, setNotationInputError] = useState<string | null>(null)
  const [shipmentIdx, setShipmentIdx] = useState(0) // 0..7 across the Step 6 sequence
  const [shipmentDeadTotal, setShipmentDeadTotal] = useState(0)
  const [shipmentHistory, setShipmentHistory] = useState<{ figId: number; cells: Cells; newDead: number }[]>([])
  const [fairPlayDemoPhase, setFairPlayDemoPhase] = useState<'pending' | 'confirmed' | 'declined'>('pending')
  // Step 8 is a two-move exercise (Sergey, 2026-12-03): move 1 opens the ascent,
  // move 2 puts F01 on the descent side. Both are checked before Next unlocks.
  const [stepClimbRightDone, setStepClimbRightDone] = useState(false)

  const toggleRule = (k: keyof typeof ruleToggles) => setRuleToggles(r => ({ ...r, [k]: !r[k] }))
  const highlights = mergeHighlights(
    ruleToggles.support ? supportHL(filled, ROWS) : new Map(),
    ruleToggles.steps ? stepsHL(filled, ROWS) : new Map(),
    ruleToggles.overhang ? overhangHL(filled, ROWS) : new Map(),
    ruleToggles.returnPath ? returnPathHL(filled, ROWS) : new Map(),
  )
  const RULE_COLORS: Record<string, string> = { support: C.green, steps: C.red, overhang: '#ffaa00', returnPath: C.cyan }

  // Resets/seeds the container for one of the new self-contained exercises (Steps 4-7).
  // Shared by the tutStep-change effect below AND each step's own "Reset" button.
  function initStep(step: number) {
    if (step === 1) {
      setSelectedFigId(1); setClickPoints([]); setNotation(''); setMessage(null)
    } else if (step === 4 || step === 5) {
      setFilled(new Set()); setPieces([]); setSelectedFigId(15); setRotIdx(0); setClickPoints([])
      setNotation(''); setMessage(null); setDeadCellAdvisory(null)
      setNotationInput(''); setNotationInputError(null); setPendingFairPlay(null)
    } else if (step === 6) {
      setFilled(new Set()); setPieces([]); setSelectedFigId(SHIPMENT_FIGS[0]); setRotIdx(0); setClickPoints([])
      setNotation(''); setMessage(null); setDeadCellAdvisory(null)
      setNotationInput(''); setNotationInputError(null)
      setShipmentIdx(0); setShipmentDeadTotal(0); setShipmentHistory([]); setPendingFairPlay(null)
    } else if (step === 7) {
      setFilled(stepClimbInitialFilled(ROWS)); setPieces([]); setSelectedFigId(null); setRotIdx(0); setClickPoints([])
      setNotation(''); setMessage(null); setDeadCellAdvisory(null); setPendingFairPlay(null); setStepClimbRightDone(false)
    }
  }

  // Step 2 of the tutorial hands the player figure #1 (Mono, one cell) -- the simplest
  // possible placement -- so the lesson isn't derailed by rotation or two-point notation.
  // Steps 4-7 each seed their own self-contained exercise via initStep above.
  useEffect(() => {
    if (mode !== 'tutorial') return
    if (tutStep === 1 || tutStep === 4 || tutStep === 5 || tutStep === 6 || tutStep === 7) {
      initStep(tutStep)
    } else if (tutStep === 8) {
      setFairPlayDemoPhase('pending')
    }
  }, [mode, tutStep])

  const selectedFig = selectedFigId != null ? FIGURES.find(f => f.id === selectedFigId) ?? null : null
  const orientations = selectedFig ? getOrientations(selectedFig.cells) : []
  const pointsNeeded = selectedFig ? (selectedFig.dots.length >= 2 ? 2 : 1) : 0

  function selectFigure(fig: Figure) {
    // Defence in depth: the bank already disables used figures, but a stale click
    // (e.g. right after undo/redo) must not select a figure that is already placed.
    if (mode === 'free' && usedFreeFigures.has(fig.id)) {
      setMessage(t('Figure {id} already used in this session.', { id: String(fig.id).padStart(2, '0') }))
      setClickPoints([]); setNotation('')
      return
    }
    setSelectedFigId(fig.id); setRotIdx(0); setClickPoints([]); setNotation(''); setMessage(null); setPendingFairPlay(null)
    freeRequestedAtRef.current = null
  }

  useEffect(() => {
    if (!selectedFig || clickPoints.length < pointsNeeded) return
    setNotation(formatNotation(selectedFig.id, clickPoints.slice(0, pointsNeeded), ROWS))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clickPoints, selectedFig?.id, pointsNeeded])

  const ghostPlacement = useMemo(() => {
    if (!selectedFig || clickPoints.length < pointsNeeded) return null
    const clicked = clickPoints.slice(0, pointsNeeded)
    const cells = pointsNeeded === 2
      ? computePlacementFromDots(selectedFig, clicked)
      : computePlacementFromAnchor(selectedFig, rotIdx, clicked[0])
    if (!cells) return null
    const result = checkPlacement(cells, filled, ROWS)
    if (!result.ok && result.reason === 'Placement goes outside the container') return { set: undefined, valid: false }
    return { set: new Set(cells.map(([r, c]) => cellKey(r, c))), valid: result.ok }
  }, [selectedFig, clickPoints, pointsNeeded, rotIdx, filled])

  const hoverPreview = useMemo(() => {
    if (!selectedFig || !hoverCell || pointsNeeded !== 2 || clickPoints.length !== 1) return null
    const [p1] = clickPoints
    if (p1.r === hoverCell.r && p1.c === hoverCell.c) return null
    // STRICT dot-order canon (Sergey, 2026-11-18): point1 = first click and the figure
    // rotates AROUND it — dot2 of the figure must land on the hovered cell. The mirrored
    // reading (hovered cell = dot1) is NEVER previewed — it was not chosen.
    const cells = computePlacementFromDots(selectedFig, [p1, hoverCell])
    if (!cells) return null
    const result = checkPlacement(cells, filled, ROWS)
    if (!result.ok && result.reason === 'Placement goes outside the container') return null
    return { set: new Set(cells.map(([r, c]) => cellKey(r, c))), valid: result.ok }
  }, [selectedFig, hoverCell, clickPoints, pointsNeeded, filled])

  // Step 5's live ghost, driven by the typed notation field instead of clicks.
  const notationPreview = useMemo(() => {
    if (!selectedFig || tutStep !== 5) return null
    const parsed = parseNotation(notationInput, ROWS)
    if ('error' in parsed) return null
    if (parsed.points.length !== pointsNeeded) return null
    const cells = pointsNeeded === 2
      ? computePlacementFromDots(selectedFig, parsed.points)
      : computePlacementFromAnchor(selectedFig, 0, parsed.points[0])
    if (!cells) return null
    const result = checkPlacement(cells, filled, ROWS)
    return { set: new Set(cells.map(([r, c]) => cellKey(r, c))), valid: result.ok }
  }, [selectedFig, notationInput, pointsNeeded, filled, tutStep])

  const displayGhost = tutStep === 5 ? notationPreview : (ghostPlacement ?? hoverPreview)
  const ghostCells = displayGhost?.set
  const ghostValid = displayGhost?.valid ?? true

  function handleCellClick(r: number, c: number) {
    if (!selectedFig) { setMessage(t('Pick a figure from the bank first.')); return }
    if (mode === 'free' && clickPoints.length === 0) freeRequestedAtRef.current = Date.now()
    if (clickPoints.length < pointsNeeded) setClickPoints(p => [...p, { r, c }])
  }

  // `explicitPoints`, when given, is used instead of `clickPoints` -- needed by
  // placeByNotation() below, since setClickPoints() wouldn't be visible yet within the
  // same call (React state updates are async).
  function place(explicitPoints?: { r: number; c: number }[]) {
    if (!selectedFig) return
    setFileNotice(null) // a new action supersedes the "saved/loaded" confirmation
    if (mode === 'free' && usedFreeFigures.has(selectedFig.id)) {
      setMessage(t('Figure {id} already used in this session.', { id: String(selectedFig.id).padStart(2, '0') }))
      setClickPoints([]); setNotation('')
      return
    }
    const clicked = (explicitPoints ?? clickPoints).slice(0, pointsNeeded)
    if (clicked.length < pointsNeeded) { setMessage(t('Click the container to mark the reference point(s) first.')); return }
    // STRICT dot-order canon (Sergey, 2026-11-18): point1 = first click (the figure then
    // rotates around it until dot2 meets the second click). No mirrored reinterpretation.
    const cells = pointsNeeded === 2
      ? computePlacementFromDots(selectedFig, clicked)
      : computePlacementFromAnchor(selectedFig, rotIdx, clicked[0])
    // Step 8, move 2 is deliberately F01-only: a bar such as F05 makes the
    // right-hand step TALLER instead of shortening the descent.
    if (mode === 'tutorial' && tutStep === 7 && stepClimbBridged && selectedFig.id !== 1 &&
        cells?.some(([, c]) => c > STEP_CLIMB_WALL_COL)) {
      setMessage(t('Only F01 (Mono) works for the descent step here — F05 raises the step instead of lowering it.'))
      setClickPoints([]); setNotation('')
      return
    }
    const cellsKey = cells ? [...cells].map(([r, c]) => cellKey(r, c)).sort().join('|') : null
    // Fair-play approval is single-use and tied to these exact cells (Sergey's canon):
    // a second Place on the same cells confirms, anything else is checked from scratch.
    const approved = cellsKey != null && pendingFairPlay?.key === cellsKey
    const result = checkPlacement(cells, filled, ROWS, approved)
    if (!result.ok) {
      if (result.needsFairPlay && cellsKey != null) {
        setPendingFairPlay({ key: cellsKey })
        setMessage(t("{reason}. In a real match this needs the opponent's fair-play OK — click Place again to confirm you'd still place it here.", { reason: translateEngineText(lang, result.reason ?? '') }))
        return
      }
      setPendingFairPlay(null)
      setMessage(t('Invalid: {reason}', { reason: translateEngineText(lang, result.reason ?? '') }))
      setClickPoints([])
      setNotation('')
      return
    }
    setPendingFairPlay(null)
    const beforeDead = computeDeadCells(filled, ROWS).size
    const next = new Set(filled)
    result.cells!.forEach(([r, c]) => next.add(cellKey(r, c)))
    const afterDead = computeDeadCells(next, ROWS).size
    const newDead = afterDead - beforeDead
    setFilled(next)
    if (mode === 'tutorial' && tutStep === 7 && selectedFig.id === 1 &&
        result.cells!.some(([r, c]) => r === ROWS - 1 && c === STEP_CLIMB_WALL_COL + 1)) {
      setStepClimbRightDone(true)
    }
    if (mode === 'free') {
      const answeredAt = Date.now()
      const requestedAt = freeRequestedAtRef.current ?? answeredAt
      const timing = {
        requestedAt: new Date(requestedAt).toISOString(),
        answeredAt: new Date(answeredAt).toISOString(),
        responseMs: answeredAt - requestedAt,
        qualification: false,
      }
      const updated = appendMove(currentRecord, {
        side: 'self', fig: selectedFig.id, dots: clicked.map(point => [point.r, point.c] as [number, number]), timing,
        // The canonical record must carry the same verdict the board just accepted —
        // otherwise appendMove re-checks without the approval and rejects an
        // overhang the player has already confirmed (Sergey, 2026-12-04).
        result: {
          ok: true,
          reason: null,
          overhangPermille: Math.round((result.overhangRatio ?? 0) * 1000),
          fairPlay: approved,
          newDead,
          sealsExit: Boolean(result.sealsExit),
        },
      })
      const move = updated.moves[updated.moves.length - 1]
      const placedPiece = pieceFromMove(move)
      const frame: FreeFrame = {
        seq: move.seq,
        filled: next,
        pieces: [...pieces, { id: placedPiece.id, cells: placedPiece.cells, dotIdx: placedPiece.dotIdx }],
        record: updated,
        notation: move.notation,
        figLabel: `${selectedFig.label} — ${selectedFig.name}`,
      }
      setFreeFrames(prev => [...prev.slice(0, freeIndex + 1), frame])
      setFreeIndex(freeIndex + 1)
      freeRequestedAtRef.current = null
    } else {
      setPieces(prev => [...prev, { id: selectedFig.id, cells: result.cells!, dotIdx: selectedFig.dots }])
    }
    setLastPlacement({ notation: notation || formatNotation(selectedFig.id, clicked, ROWS), figLabel: `${selectedFig.label} — ${selectedFig.name}` })
    setMessage(null)
    setClickPoints([])
    setNotation('')
    setNotationInput(''); setNotationInputError(null)
    if (mode === 'tutorial') {
      if (tutStep === 1) setTutStep(2)
      else if (tutStep === 4 || tutStep === 5 || tutStep === 7) setDeadCellAdvisory(newDead)
      else if (tutStep === 6) {
        setDeadCellAdvisory(newDead)
        setShipmentDeadTotal(t => t + newDead)
        setShipmentHistory(h => [...h, { figId: selectedFig.id, cells: result.cells!, newDead }])
        const nextIdx = shipmentIdx + 1
        setShipmentIdx(nextIdx)
        if (nextIdx < SHIPMENT_FIGS.length) { setSelectedFigId(SHIPMENT_FIGS[nextIdx]); setRotIdx(0) }
        else setSelectedFigId(null)
      }
    }
  }

  // Step 5 (and, as an alternate input, Step 6): parse the typed notation field and
  // place it through the exact same checkPlacement/dead-cell path as a click -- notation
  // is just a different way of specifying the same reference points, never a shortcut
  // around the engine.
  function placeByNotation() {
    if (!selectedFig) return
    const parsed = parseNotation(notationInput, ROWS)
    if ('error' in parsed) { setNotationInputError(parsed.error); return }
    if (parsed.figureId !== selectedFig.id) {
      setNotationInputError(t('That notation is for figure {id}, not {label}.', { id: String(parsed.figureId).padStart(2, '0'), label: selectedFig.label }))
      return
    }
    if (parsed.points.length !== pointsNeeded) {
      setNotationInputError(t('{label} needs {n} reference point(s) — got {m}.', { label: selectedFig.label, n: pointsNeeded, m: parsed.points.length }))
      return
    }
    setNotationInputError(null)
    place(parsed.points)
  }

  function resetLastShipment() {
    if (shipmentHistory.length === 0) return
    const last = shipmentHistory[shipmentHistory.length - 1]
    setFilled(f => {
      const next = new Set(f)
      last.cells.forEach(([r, c]) => next.delete(cellKey(r, c)))
      return next
    })
    setPieces(prev => prev.slice(0, -1))
    setShipmentHistory(h => h.slice(0, -1))
    setShipmentDeadTotal(t => Math.max(0, t - last.newDead))
    setShipmentIdx(i => Math.max(0, i - 1))
    setSelectedFigId(last.figId); setRotIdx(0); setClickPoints([]); setNotation(''); setMessage(null); setDeadCellAdvisory(null)
    setNotationInput(''); setNotationInputError(null)
  }

  function goBack() {
    setTutStep(s => Math.max(0, s - 1))
  }

  function resetFreeSession() {
    setFreeFrames([emptyFreeFrame(createMatch({ mode: 'sandbox' }))])
    setFreeIndex(0)
    freeRequestedAtRef.current = null
    setPendingFairPlay(null) // an approval never outlives the position it was given for
  }

  function clearContainer() {
    setFilled(new Set()); setPieces([]); setSelectedFigId(null); setClickPoints([])
    setNotation(''); setMessage(null); setPendingFairPlay(null); setFileNotice(null)
    resetFreeSession()
  }

  function startFreeMode() {
    clearContainer()
    setMode('free')
  }

  function restartTutorial() {
    clearContainer()
    setMode('tutorial')
    setTutStep(0)
  }

  function gotoFreeFrame(index: number) {
    const frame = freeFrames[index]
    if (!frame) return
    setFreeIndex(index)
    setFilled(new Set(frame.filled))
    setPieces(frame.pieces.map(piece => ({ ...piece, cells: piece.cells.map(([r, c]) => [r, c] as [number, number]) })))
    setLastPlacement(frame.notation ? { notation: frame.notation, figLabel: frame.figLabel } : null)
    setClickPoints([]); setNotation(''); setMessage(null); setSelectedFigId(null); setFileNotice(null)
    setPendingFairPlay(null) // undo/redo invalidates any fair-play approval given earlier
    freeRequestedAtRef.current = null
  }

  // Sergey, 2026-12-04: save/load is file work — Save As writes a `puzzlestow-match`
  // JSON into a folder the player picks, load reads one back from disk and verifies it.
  async function saveFreeState() {
    try {
      const result = await saveRecordToFile(currentRecord)
      if (result.status === 'cancelled') return
      setFileNotice(t('Session saved to {file}.', { file: result.fileName ?? '' }))
      setMessage(null)
    } catch {
      setFileNotice(null)
      setMessage(t('Failed to save the session to a file.'))
    }
  }

  async function loadFreeState() {
    try {
      const outcome = await loadTextFromFile()
      if (outcome.status === 'cancelled' || !outcome.text) return
      // Sandbox review shows only the player's own moves: a single `puzzlestow-match`
      // record or the `self` half of a Practice/Dev session bundle.
      const record = prepareSandboxRecord(parseReviewGameText(outcome.text))
      const frames = framesFromMatchRecord(record)
      setFreeFrames(frames)
      setFreeIndex(frames.length - 1)
      const last = frames[frames.length - 1]
      setFilled(new Set(last.filled))
      setPieces(last.pieces.map(piece => ({ ...piece, cells: piece.cells.map(([r, c]) => [r, c] as [number, number]) })))
      setLastPlacement(last.notation ? { notation: last.notation, figLabel: last.figLabel } : null)
      setClickPoints([]); setNotation(''); setSelectedFigId(null); setMessage(null)
      setFileNotice(t('Session loaded from {file}.', { file: outcome.fileName ?? '' }))
    } catch (error) {
      setFileNotice(null)
      const ownOnly = error instanceof Error && /own moves/.test(error.message)
      setMessage(t(ownOnly ? 'Sandbox review shows your own moves only.' : 'That file is not a valid puzzlestow-match record.'))
    }
  }

  // Step-height illustration (now folded into Step 3's rule overview, panel 2 of 4):
  // built from the real engine (rules.ts checkPlacement), not a hand-written screenshot,
  // so it can never drift out of sync with the actual rule (item 6, 2026-09-08 TODO --
  // the >3-cell step-height rule).
  const step4Demo = useMemo(() => {
    // Sergey, 2026-12-03: the old demo put the 5-cell F05 bar IN column 0 — that
    // is an immediate 44d loss (the exit is sealed), not a teaching example for
    // the >3 step rule. Move the wall into the container so the entrance stays
    // open, then show that the far side is still unreachable. The right-hand
    // landing step has to be prepared BEFORE the wall goes up; once it is 5
    // high, no build-up can take cargo across it.
    const demoFilled = new Set<string>()
    for (let r = ROWS - 5; r <= ROWS - 1; r++) demoFilled.add(cellKey(r, 5))
    const attempt: Cells = [[ROWS - 1, 6]]
    const result = checkPlacement(attempt, demoFilled, ROWS)
    return { cells: demoFilled, ghost: new Set(attempt.map(([r, c]) => cellKey(r, c))), result }
  }, [])

  // Step 3 (2026-09-09): a static, non-blocking overview of all four hard placement
  // rules -- each panel built from the real engine exactly like step4Demo above, never
  // hand-written copy that could drift from what checkPlacement actually enforces.
  const ruleOverviewDemos = useMemo(() => {
    const support = (() => {
      const f = new Set<string>()
      const attempt: Cells = [[ROWS - 4, 7]]
      return { filled: f, ghost: new Set(attempt.map(([r, c]) => cellKey(r, c))), result: checkPlacement(attempt, f, ROWS) }
    })()
    const overhang = (() => {
      const f = new Set<string>([cellKey(ROWS - 1, 5)])
      const attempt: Cells = [[ROWS - 2, 5], [ROWS - 2, 6], [ROWS - 2, 7], [ROWS - 2, 8]]
      return { filled: f, ghost: new Set(attempt.map(([r, c]) => cellKey(r, c))), result: checkPlacement(attempt, f, ROWS) }
    })()
    // 44d/44e canon (Sergey, 2026-12-03): sealing the exit is a LEGAL move that
    // costs the game, not a rejected one. The old demo filled every cell but A0
    // and claimed rejection — the engine actually allowed that move. A 4-cell
    // stack at the entrance is the verified sealsExit=true case (3 cells stays open).
    const returnPath = (() => {
      const f = new Set<string>()
      const attempt: Cells = [[ROWS - 4, 0], [ROWS - 3, 0], [ROWS - 2, 0], [ROWS - 1, 0]]
      return { filled: f, ghost: new Set(attempt.map(([r, c]) => cellKey(r, c))), result: checkPlacement(attempt, f, ROWS) }
    })()
    return [
      { ...overviewPanels[0], demo: support },
      { ...overviewPanels[1], demo: { filled: step4Demo.cells, ghost: step4Demo.ghost, result: step4Demo.result } },
      { ...overviewPanels[2], demo: overhang },
      { ...overviewPanels[3], demo: returnPath },
    ]
  }, [step4Demo, overviewPanels])

  // Step 8: same >50%-overhang scenario as the Step 3 overview panel, but interactive --
  // walked through BOTH outcomes (confirm / decline), which the real free-mode double-
  // click flow can't show on its own since Sandbox has no live second player.
  const fairPlayDemo = useMemo(() => {
    const f = new Set<string>([cellKey(ROWS - 1, 5)])
    const attempt: Cells = [[ROWS - 2, 5], [ROWS - 2, 6], [ROWS - 2, 7], [ROWS - 2, 8]]
    return { filled: f, attempt, ghost: new Set(attempt.map(([r, c]) => cellKey(r, c))) }
  }, [])
  const fairPlayCheck = checkPlacement(fairPlayDemo.attempt, fairPlayDemo.filled, ROWS, fairPlayDemoPhase === 'confirmed')

  const stepClimbAboveWallRow = ROWS - 5
  const stepClimbBridged = (() => {
    if (tutStep !== 7) return false
    if (filled.has(cellKey(stepClimbAboveWallRow, STEP_CLIMB_WALL_COL))) return true
    return checkPlacement([[stepClimbAboveWallRow, STEP_CLIMB_WALL_COL]], filled, ROWS).ok
  })()
  // Move 1 is complete once the engine says the space above the wall is reachable —
  // the player may use ANY figure for the ascent (Sergey, 2026-12-03).
  const stepClimbDone = stepClimbBridged

  return (
    <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }}>
      <div style={{ background: C.graphite2, borderBottom: `1px solid ${C.steelDim}30` }} className="px-4 md:px-6 py-3 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-4">
          <span style={{ color: C.steel, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{t('SANDBOX')}</span>
          <span style={{ background: `${C.steelDim}40`, color: C.steel, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, padding: '3px 10px' }}>
            {mode === 'free'
              ? `${t('UNRATED')} · ${t('ONE SET OF 27 FIGURES')} · 15×${ROWS}`
              : `${t('UNRATED')} · ${t('FREE')} PLACEMENT · 15×${ROWS}`}
          </span>
          {mode === 'tutorial' && (
            <span style={{ background: `${C.cyan}20`, color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, padding: '3px 10px' }}>
              {t('TUTORIAL · STEP {step} OF {total}', { step: Math.min(tutStep + 1, TOTAL_TUT_STEPS), total: TOTAL_TUT_STEPS })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {mode === 'free' && (
            <button onClick={restartTutorial} style={{ color: C.steel, border: `1px solid ${C.steelDim}`, fontSize: 12, padding: '4px 12px' }}
              className="hover:text-deck transition-colors">{t('Restart tutorial')}</button>
          )}
          {mode === 'tutorial' && tutStep > 0 && tutStep <= TOTAL_TUT_STEPS && (
            <button onClick={goBack} style={{ color: C.steel, border: `1px solid ${C.steelDim}`, fontSize: 12, padding: '4px 12px', cursor: 'pointer' }}
              className="hover:text-deck transition-colors">{t('← Back')}</button>
          )}
          {mode === 'tutorial' && tutStep < TOTAL_TUT_STEPS && (
            <button onClick={startFreeMode} style={{ color: C.steel, border: `1px solid ${C.steelDim}`, fontSize: 12, padding: '4px 12px' }}
              className="hover:text-deck transition-colors">{t('Skip to free sandbox')}</button>
          )}
          {/* Sergey, 2026-12-03: Practice is reachable only from the Sandbox — the badge
              is earned here, so the entry lives here too (unbadged players land on NoviceGate). */}
          <button onClick={() => setPage('practice')} style={{ color: hasBadge ? C.cyan : C.steel, border: `1px solid ${hasBadge ? C.cyan : C.steelDim}`, fontSize: 12, padding: '4px 12px' }}
            className="hover:text-deck transition-colors">{t('Practice →')}</button>
          {(mode === 'free' || (mode === 'tutorial' && tutStep === 1)) && (
            <button onClick={() => (mode === 'free' ? clearContainer() : initStep(1))} style={{ color: C.steel, border: `1px solid ${C.steelDim}`, fontSize: 12, padding: '4px 12px' }}
              className="hover:text-deck transition-colors">{t('Clear container')}</button>
          )}
        </div>
      </div>

      {mode === 'tutorial' && tutStep === 0 && (
        <div className="max-w-2xl mx-auto px-4 py-8">
          <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 12, marginBottom: 12 }}>{t('STEP 1 OF 10 — THE GOAL')}</p>
          <h2 style={{ color: C.deck, fontSize: 26, fontWeight: 700, marginBottom: 16 }}>{t('Stow cargo, close rows and columns')}</h2>
          <p style={{ color: C.steel, fontSize: 15, lineHeight: 1.6, marginBottom: 28 }}>
            {t('In a real match your opponent chooses which cargo figure you receive next, and you place it in your container. Fill every cell of a row or a column and it closes — closing 5 rows and/or columns first wins the game. This sandbox skips the opponent: pick any figure, any time, and see how placement really works before you play for real.')}
          </p>
          <button onClick={() => setTutStep(1)} style={{ background: C.blue, color: C.deck, fontWeight: 600, fontSize: 14, padding: '12px 28px', border: 'none', cursor: 'pointer' }}>{t('Start →')}</button>
        </div>
      )}

      {mode === 'tutorial' && tutStep === 1 && selectedFig && (
        <div className="max-w-5xl mx-auto px-4 py-4 grid md:grid-cols-[1fr_320px] gap-6">
          <div>
            <div className="overflow-x-auto">
              <ContainerGrid filledCells={filled} rows={ROWS} showJKSeparator cellSize={24}
                pieces={pieces} onCellClick={handleCellClick}
                onCellHover={(r, c) => setHoverCell({ r, c })} onCellLeave={() => setHoverCell(null)}
                ghostCells={ghostCells} ghostValid={ghostValid} markCells={clickPoints} />
            </div>
            {message && <BoardMessage text={message} cellSize={24} />}
          </div>
          <div style={{ border: `1px solid ${C.cyan}40`, background: C.graphite2 }} className="p-4 h-fit">
            <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: 10 }}>{t('STEP 2 OF 10 — ENTRANCE & FIRST PLACEMENT')}</p>
            <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6, marginBottom: 16 }}>
              {t('The turquoise cell is')} <b style={{ color: C.cyan }}>A0</b> {t("— the entrance. Every piece of cargo must be reachable from here. You've been handed figure")} <b style={{ color: C.deck }}>{selectedFig.label} — {selectedFig.name}</b>,{' '}
              {t('a single cell — the simplest placement there is.')}
            </p>
            <p style={{ color: C.steelDim, fontSize: 12, marginBottom: 12 }}>{t('Click any cell on the bottom row to place it.')}</p>
            <div style={{ background: C.graphite, border: `1px solid ${C.cyan}22`, padding: 14 }} className="flex items-center justify-center mb-4">
              <FigurePreview cells={selectedFig.cells} cardSize={60} color={C.cyan} cellPx={14} dots={selectedFig.dots} number={selectedFig.id} />
            </div>
            <FirstDotHint style={{ marginTop: -8, marginBottom: 12 }} />
            <button onClick={() => place()} disabled={clickPoints.length < pointsNeeded}
              style={{ background: clickPoints.length >= pointsNeeded ? C.cyan : C.steelDim, color: C.graphite, fontWeight: 700, fontSize: 13, padding: '10px 20px', border: 'none', width: '100%', cursor: clickPoints.length >= pointsNeeded ? 'pointer' : 'default' }}>
              {t('Place')}
            </button>
          </div>
        </div>
      )}

      {mode === 'tutorial' && tutStep === 2 && lastPlacement && (
        <div className="max-w-2xl mx-auto px-4 py-8">
          <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 12, marginBottom: 12 }}>{t('STEP 3 OF 10 — NOTATION')}</p>
          <h2 style={{ color: C.deck, fontSize: 24, fontWeight: 700, marginBottom: 16 }}>{t('You just recorded your first move')}</h2>
          <p style={{ color: C.steelDim, fontSize: 12, marginBottom: 8 }}>{lastPlacement.figLabel}</p>
          <div style={{ background: C.graphite2, border: `1px solid ${C.cyan}30`, padding: '18px 24px', marginBottom: 20 }}>
            <code style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 22, fontWeight: 700 }}>{lastPlacement.notation}</code>
          </div>
          <p style={{ color: C.steel, fontSize: 15, lineHeight: 1.6, marginBottom: 28 }}>
            {t("That's the figure's number followed by the cell(s) its reference dots landed on — the same notation you'll report to your opponent (or the server records) in a real match. Every figure has 1 or 2 reference dots; a wider figure needs two cells to pin down its rotation. A single-cell figure like this one, and F16, are symmetric in every plane — one dot is enough for them.")}
          </p>
          <button onClick={() => setTutStep(3)} style={{ background: C.blue, color: C.deck, fontWeight: 600, fontSize: 14, padding: '12px 28px', border: 'none', cursor: 'pointer' }}>{t('Next →')}</button>
        </div>
      )}

      {mode === 'tutorial' && tutStep === 3 && (() => {
        const panel = ruleOverviewDemos[rulesPanelIdx]
        const res = panel.demo.result
        const sealed = res.ok && res.sealsExit === true
        const verdictColor = !res.ok || sealed ? C.red : C.green
        const verdict = sealed
          ? t('Placement allowed — but the return path is sealed: 44d loss.')
          : res.ok ? t('Placement allowed.') : t(res.reason ?? '')
        return (
          <div className="max-w-3xl mx-auto px-4 py-6">
            <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 12, marginBottom: 12, textAlign: 'left' }}>
              {t('STEP 4 OF 10 — CORE RULES ({cur}/4 — {title})', { cur: rulesPanelIdx + 1, title: panel.title })}
            </p>
            <h2 style={{ color: C.deck, fontSize: 24, fontWeight: 700, marginBottom: 16, textAlign: 'left' }}>{panel.headline}</h2>
            <p style={{ color: C.steel, fontSize: 15, lineHeight: 1.6, marginBottom: 24, textAlign: 'left' }}>{panel.body}</p>
            <div className="flex justify-start mb-4">
              <ContainerGrid filledCells={panel.demo.filled} rows={ROWS} cellSize={20}
                ghostCells={panel.demo.ghost} ghostValid={res.ok && !sealed} />
            </div>
            <div style={{ background: `${verdictColor}12`, border: `1px solid ${verdictColor}40`, padding: '14px 18px', marginBottom: 20, textAlign: 'left' }}>
              <code style={{ color: verdictColor, fontFamily: "'JetBrains Mono',monospace", fontSize: 13 }}>{verdict}</code>
            </div>
            <p style={{ color: C.steelDim, fontSize: 13, lineHeight: 1.6, marginBottom: 24, textAlign: 'left' }}>{panel.note}</p>
            <div className="flex justify-start items-center gap-3">
              {rulesPanelIdx > 0 && (
                <button onClick={() => setRulesPanelIdx(i => i - 1)} style={{ color: C.steelDim, border: `1px solid ${C.steelDim}40`, fontSize: 13, padding: '10px 18px', cursor: 'pointer' }} className="hover:text-deck transition-colors">{t('← Prev rule')}</button>
              )}
              {rulesPanelIdx < ruleOverviewDemos.length - 1 ? (
                <button onClick={() => setRulesPanelIdx(i => i + 1)} style={{ background: C.blue, color: C.deck, fontWeight: 600, fontSize: 14, padding: '12px 28px', border: 'none', cursor: 'pointer' }}>{t('Next rule →')}</button>
              ) : (
                <button onClick={() => { setRulesPanelIdx(0); setTutStep(4) }} style={{ background: C.blue, color: C.deck, fontWeight: 600, fontSize: 14, padding: '12px 28px', border: 'none', cursor: 'pointer' }}>{t('Next step →')}</button>
              )}
            </div>
          </div>
        )
      })()}

      {mode === 'tutorial' && tutStep === 4 && selectedFig && (
        <div className="max-w-5xl mx-auto px-4 py-4 grid md:grid-cols-[1fr_340px] gap-6">
          <div>
            <div className="overflow-x-auto">
              <ContainerGrid filledCells={filled} rows={ROWS} showJKSeparator cellSize={24}
                pieces={pieces} onCellClick={handleCellClick}
                onCellHover={(r, c) => setHoverCell({ r, c })} onCellLeave={() => setHoverCell(null)}
                ghostCells={ghostCells} ghostValid={ghostValid} markCells={clickPoints} />
            </div>
            {message && <BoardMessage text={message} cellSize={24} />}
            {deadCellAdvisory != null && (
              deadCellAdvisory > 0
                ? <p style={{ color: '#ffaa00', fontSize: 13, marginTop: 10 }}>{t('This placement walled off {n} cell(s) — they can never receive cargo now. Try Reset for a cleaner spot.', { n: deadCellAdvisory })}</p>
                : <p style={{ color: C.green, fontSize: 13, marginTop: 10 }}>{t('Clean placement — no cells were walled off.')}</p>
            )}
          </div>
          <div style={{ border: `1px solid ${C.cyan}40`, background: C.graphite2 }} className="p-4 h-fit">
            <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: 10 }}>{t('STEP 5 OF 10 — MEET F15: PLACE BY POINTS')}</p>
            <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6, marginBottom: 16 }}>
              <b style={{ color: C.deck }}>{selectedFig.label} — {selectedFig.name}</b> {t('needs')} <b style={{ color: C.cyan }}>{t('two')}</b> {t("reference points, not one — a single point can't pin down both where and which way an asymmetric shape sits. The first click and the second aren't interchangeable: swap their order and you get a different orientation.")}
            </p>
            <div style={{ background: C.graphite, border: `1px solid ${C.cyan}22`, padding: 14 }} className="flex items-center justify-center mb-4">
              <FigurePreview cells={selectedFig.cells} cardSize={70} color={C.cyan} cellPx={14} dots={selectedFig.dots} number={selectedFig.id} />
            </div>
            <FirstDotHint style={{ marginTop: -8, marginBottom: 12 }} />
            <p style={{ color: C.steelDim, fontSize: 12, marginBottom: 8 }}>
              {t('Click two cells in the container, in order. Try to place it without walling off any cell — you\'ll find out right after whether you did.')}
            </p>
            {notation && <code style={{ color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13, display: 'block', marginBottom: 12 }}>{notation}</code>}
            <div className="flex gap-2 mb-3">
              <button onClick={() => place()} disabled={clickPoints.length < pointsNeeded}
                style={{ background: clickPoints.length >= pointsNeeded ? C.cyan : C.steelDim, color: C.graphite, fontWeight: 700, fontSize: 13, padding: '10px 16px', border: 'none', flex: 1, cursor: clickPoints.length >= pointsNeeded ? 'pointer' : 'default' }}>{t('Place')}</button>
              <button onClick={() => initStep(4)} style={{ color: C.steelDim, border: `1px solid ${C.steelDim}40`, fontSize: 13, padding: '10px 14px', cursor: 'pointer' }} className="hover:text-deck transition-colors">{t('Reset')}</button>
            </div>
            {deadCellAdvisory != null && (
              <button onClick={() => setTutStep(5)} style={{ background: C.blue, color: C.deck, fontWeight: 600, fontSize: 13, padding: '10px 18px', border: 'none', width: '100%', cursor: 'pointer' }}>{t('Next →')}</button>
            )}
          </div>
        </div>
      )}

      {mode === 'tutorial' && tutStep === 5 && selectedFig && (
        <div className="max-w-5xl mx-auto px-4 py-4 grid md:grid-cols-[1fr_340px] gap-6">
          <div>
            <div className="overflow-x-auto">
              <ContainerGrid filledCells={filled} rows={ROWS} showJKSeparator cellSize={24}
                pieces={pieces} ghostCells={ghostCells} ghostValid={ghostValid} />
            </div>
            {deadCellAdvisory != null && (
              deadCellAdvisory > 0
                ? <p style={{ color: '#ffaa00', fontSize: 13, marginTop: 10 }}>{t('This placement walled off {n} cell(s) — they can never receive cargo now. Try Reset for a cleaner spot.', { n: deadCellAdvisory })}</p>
                : <p style={{ color: C.green, fontSize: 13, marginTop: 10 }}>{t('Clean placement — no cells were walled off.')}</p>
            )}
          </div>
          <div style={{ border: `1px solid ${C.cyan}40`, background: C.graphite2 }} className="p-4 h-fit">
            <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: 10 }}>{t('STEP 6 OF 10 — PLACE BY NOTATION')}</p>
            <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6, marginBottom: 16 }}>
              {t('Same figure, same two reference dots — this time write where they land instead of clicking them. Format: figure id, then each point as a row letter and column number, e.g. {ex}.', { ex: '15D4B3' })}
            </p>
            <div style={{ background: C.graphite, border: `1px solid ${C.cyan}22`, padding: 14 }} className="flex items-center justify-center mb-4">
              <FigurePreview cells={selectedFig.cells} cardSize={70} color={C.cyan} cellPx={14} dots={selectedFig.dots} number={selectedFig.id} />
            </div>
            <FirstDotHint style={{ marginTop: -8, marginBottom: 12 }} />
            <input value={notationInput} onChange={e => setNotationInput(e.target.value)}
              placeholder={`15${rowToLetter(ROWS - 1, ROWS)}5${rowToLetter(ROWS - 2, ROWS)}7`}
              style={{ width: '100%', background: C.graphite, border: `1px solid ${C.cyan}40`, color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 14, padding: '10px 12px', marginBottom: 8 }} />
            {notationInputError && <p style={{ color: C.red, fontSize: 12, marginBottom: 8 }}>{notationInputError}</p>}
            <div className="flex gap-2 mb-3">
              <button onClick={placeByNotation} disabled={!notationInput}
                style={{ background: notationInput ? C.cyan : C.steelDim, color: C.graphite, fontWeight: 700, fontSize: 13, padding: '10px 16px', border: 'none', flex: 1, cursor: notationInput ? 'pointer' : 'default' }}>{t('Place')}</button>
              <button onClick={() => initStep(5)} style={{ color: C.steelDim, border: `1px solid ${C.steelDim}40`, fontSize: 13, padding: '10px 14px', cursor: 'pointer' }} className="hover:text-deck transition-colors">{t('Reset')}</button>
            </div>
            {deadCellAdvisory != null && (
              <button onClick={() => setTutStep(6)} style={{ background: C.blue, color: C.deck, fontWeight: 600, fontSize: 13, padding: '10px 18px', border: 'none', width: '100%', cursor: 'pointer' }}>Next →</button>
            )}
          </div>
        </div>
      )}

      {mode === 'tutorial' && tutStep === 6 && (
        <div className="max-w-5xl mx-auto px-4 py-4 grid md:grid-cols-[1fr_340px] gap-6">
          <div>
            <div className="overflow-x-auto">
              <ContainerGrid filledCells={filled} rows={ROWS} showJKSeparator cellSize={24}
                pieces={pieces} onCellClick={handleCellClick}
                onCellHover={(r, c) => setHoverCell({ r, c })} onCellLeave={() => setHoverCell(null)}
                ghostCells={ghostCells} ghostValid={ghostValid} markCells={clickPoints} />
            </div>
            {message && <BoardMessage text={message} cellSize={24} />}
            {deadCellAdvisory != null && (
              deadCellAdvisory > 0
                ? <p style={{ color: '#ffaa00', fontSize: 13, marginTop: 10 }}>{t('That one walled off {n} cell(s).', { n: deadCellAdvisory })}</p>
                : <p style={{ color: C.green, fontSize: 13, marginTop: 10 }}>{t('Clean — no cells walled off.')}</p>
            )}
          </div>
          <div style={{ border: `1px solid ${C.cyan}40`, background: C.graphite2 }} className="p-4 h-fit">
            <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: 10 }}>
              {t('STEP 7 OF 10 — {phase}', { phase:
                shipmentIdx < SHIPMENT_CORE_COUNT ? t('SHIPMENT {n} OF {m}', { n: shipmentIdx + 1, m: SHIPMENT_CORE_COUNT })
                : shipmentIdx < SHIPMENT_FIGS.length ? t('BONUS {n} OF {m}', { n: shipmentIdx - SHIPMENT_CORE_COUNT + 1, m: SHIPMENT_FIGS.length - SHIPMENT_CORE_COUNT })
                : t('ALL SHIPMENTS DONE') })}
            </p>
            <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6, marginBottom: 12 }}>
              {t('A dead cell is an empty cell that can no longer receive cargo — the loader has no passable route to it. Every new dead cell is a cell lost for the rest of the game, and with it the chance to close the column and row that contain it.')}
            </p>
            <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6, marginBottom: 12 }}>
              {t('Five figures, fed one at a time — just like a real opponent handing you cargo. Place each one, by clicking or by notation, and try to finish all five with {zero} dead cells. Two harder bonus figures follow if you want more practice.', { zero: t('zero') })}
            </p>
            {selectedFig && shipmentIdx < SHIPMENT_FIGS.length && (
              <div style={{ background: C.graphite, border: `1px solid ${C.cyan}22`, padding: 14 }} className="flex items-center justify-center mb-4">
                <FigurePreview cells={selectedFig.cells} cardSize={70} color={C.cyan} cellPx={14} dots={selectedFig.dots} number={selectedFig.id} />
              </div>
            )}
            {selectedFig && shipmentIdx < SHIPMENT_FIGS.length && (
              <>
                {notation && <code style={{ color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13, display: 'block', marginBottom: 10 }}>{notation}</code>}
                <div className="flex gap-2 mb-3">
                  <button onClick={() => place()} disabled={clickPoints.length < pointsNeeded}
                    style={{ background: clickPoints.length >= pointsNeeded ? C.cyan : C.steelDim, color: C.graphite, fontWeight: 700, fontSize: 12, padding: '8px 14px', border: 'none', flex: 1, cursor: clickPoints.length >= pointsNeeded ? 'pointer' : 'default' }}>{t('Place (click points)')}</button>
                </div>
                <input value={notationInput} onChange={e => setNotationInput(e.target.value)}
                  placeholder={t('or type notation, e.g. {ex}', { ex: '08C0B0A0A1' })}
                  style={{ width: '100%', background: C.graphite, border: `1px solid ${C.cyan}40`, color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13, padding: '8px 10px', marginBottom: 8 }} />
                {notationInputError && <p style={{ color: C.red, fontSize: 12, marginBottom: 8 }}>{notationInputError}</p>}
                <button onClick={placeByNotation} disabled={!notationInput}
                  style={{ background: notationInput ? C.cyan : C.steelDim, color: C.graphite, fontWeight: 700, fontSize: 12, padding: '8px 14px', border: 'none', width: '100%', cursor: notationInput ? 'pointer' : 'default', marginBottom: 12 }}>{t('Place (from notation)')}</button>
              </>
            )}
            <p style={{ color: C.steelDim, fontSize: 12, marginBottom: 12 }}>{t('Dead cells so far: {n}', { n: shipmentDeadTotal })}</p>
            <div className="flex gap-2">
              <button onClick={resetLastShipment} disabled={shipmentHistory.length === 0}
                style={{ color: shipmentHistory.length ? C.steelDim : `${C.steelDim}50`, border: `1px solid ${C.steelDim}40`, fontSize: 12, padding: '8px 10px', flex: 1, cursor: shipmentHistory.length ? 'pointer' : 'default' }}
                className={shipmentHistory.length ? 'hover:text-deck transition-colors' : ''}>{t('Reset last')}</button>
              <button onClick={() => initStep(6)} style={{ color: C.steelDim, border: `1px solid ${C.steelDim}40`, fontSize: 12, padding: '8px 10px', flex: 1, cursor: 'pointer' }} className="hover:text-deck transition-colors">{t('Reset all')}</button>
              {shipmentIdx >= SHIPMENT_CORE_COUNT && (
                <button onClick={() => setTutStep(7)} style={{ background: C.blue, color: C.deck, fontWeight: 600, fontSize: 12, padding: '8px 14px', border: 'none', flex: 1, cursor: 'pointer' }}>{t('Next →')}</button>
              )}
            </div>
          </div>
        </div>
      )}

      {mode === 'tutorial' && tutStep === 7 && (
        <div className="max-w-5xl mx-auto px-4 py-4 grid md:grid-cols-[1fr_340px] gap-6">
          <div>
            <div className="overflow-x-auto">
              <ContainerGrid filledCells={filled} rows={ROWS} showJKSeparator cellSize={24}
                pieces={pieces} onCellClick={handleCellClick}
                onCellHover={(r, c) => setHoverCell({ r, c })} onCellLeave={() => setHoverCell(null)}
                ghostCells={ghostCells} ghostValid={ghostValid} markCells={clickPoints} />
            </div>
            {message && <BoardMessage text={message} cellSize={24} />}
            {deadCellAdvisory != null && stepClimbBridged && (
              deadCellAdvisory > 0
                ? <p style={{ color: '#ffaa00', fontSize: 13, marginTop: 10 }}>{t('That placement walled off {n} cell(s). Reset and try another spot for a clean one.', { n: deadCellAdvisory })}</p>
                : <p style={{ color: C.green, fontSize: 13, marginTop: 10 }}>{t('Clean — 0 new dead cells.')}</p>
            )}
          </div>
          <div style={{ border: `1px solid ${C.cyan}40`, background: C.graphite2 }} className="p-4 h-fit">
            <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: 10 }}>{t('STEP 8 OF 10 — CLIMBING (AND CAREFULLY DESCENDING) A TALL STEP')}</p>
            {!stepClimbBridged ? (
              <>
                <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6, marginBottom: 16 }}>
                  {t('Move 1 of 2 — F4 stands vertically in column 7, a 4-cell wall from A7 to D7. Put any figure on A6, the floor cell directly left of the wall: that opens the ascent on the left. Pick F01–F03, click A6, then Place.')}
                </p>
                <div className="flex gap-2 mb-3">
                  {[1, 2, 3].map(id => {
                    const f = FIGURES.find(ff => ff.id === id)!
                    return (
                      <button key={id} onClick={() => selectFigure(f)}
                        style={{ background: selectedFigId === id ? C.cyan : 'transparent', color: selectedFigId === id ? C.graphite : C.cyan, border: `1px solid ${C.cyan}`, fontWeight: 700, fontSize: 12, padding: '10px 8px', flex: 1, cursor: 'pointer' }}>
                        {f.label}
                      </button>
                    )
                  })}
                </div>
              </>
            ) : (
              <>
                <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6, marginBottom: 16 }}>
                  {t('Move 2 of 2 — the ascent is open. Now put F01 (Mono) on A8, the floor cell directly RIGHT of the wall. That leaves a 3-cell descent from the wall top. Only F01 shortens the step: F05 would raise the step instead. Click A8, then Place — Next unlocks after both checked moves.')}
                </p>
                <div className="flex gap-2 mb-3">
                  {[5, 1].map(id => {
                    const f = FIGURES.find(ff => ff.id === id)!
                    return (
                      <button key={id} onClick={() => selectFigure(f)}
                        style={{ background: selectedFigId === id ? C.cyan : 'transparent', color: selectedFigId === id ? C.graphite : C.cyan, border: `1px solid ${C.cyan}`, fontWeight: 700, fontSize: 12, padding: '10px 8px', flex: 1, cursor: 'pointer' }}>
                        {f.label} — {f.name}
                      </button>
                    )
                  })}
                </div>
              </>
            )}
            {selectedFig && (
              <>
                {notation && <code style={{ color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13, display: 'block', marginBottom: 10 }}>{notation}</code>}
                <button onClick={() => place()} disabled={clickPoints.length < pointsNeeded}
                  style={{ background: clickPoints.length >= pointsNeeded ? C.cyan : C.steelDim, color: C.graphite, fontWeight: 700, fontSize: 12, padding: '10px 14px', border: 'none', width: '100%', cursor: clickPoints.length >= pointsNeeded ? 'pointer' : 'default', marginBottom: 10 }}>{t('Place')}</button>
              </>
            )}
            <div className="flex gap-2">
              <button onClick={() => initStep(7)} style={{ color: C.steelDim, border: `1px solid ${C.steelDim}40`, fontSize: 12, padding: '8px 12px', flex: 1, cursor: 'pointer' }} className="hover:text-deck transition-colors">{t('Reset')}</button>
              {/* Sergey, 2026-12-03: no skip here — the system checks exactly two
                  moves (left ascent, then F01 descent on the right). */}
              <button onClick={() => setTutStep(8)} disabled={!stepClimbDone || !stepClimbRightDone}
                style={{ background: stepClimbDone && stepClimbRightDone ? C.blue : C.steelDim, color: C.deck, fontWeight: 600, fontSize: 12, padding: '8px 14px', border: 'none', flex: 1, cursor: stepClimbDone && stepClimbRightDone ? 'pointer' : 'default' }}>
                {t('Next →')}
              </button>
            </div>
            {!(stepClimbDone && stepClimbRightDone) && (
              <p style={{ color: C.steelDim, fontSize: 11, marginTop: 8 }}>
                {t(stepClimbDone ? 'One move left: F01 on A8 (right of the wall).' : 'Two checked moves: left figure for the ascent, then F01 on the right for the descent.')}
              </p>
            )}
          </div>
        </div>
      )}

      {mode === 'tutorial' && tutStep === 8 && (
        <div className="max-w-3xl mx-auto px-4 py-6">
          <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 12, marginBottom: 12, textAlign: 'left' }}>{t('STEP 9 OF 10 — FAIR PLAY, BOTH WAYS')}</p>
          <h2 style={{ color: C.deck, fontSize: 24, fontWeight: 700, marginBottom: 16, textAlign: 'left' }}>{t('Your opponent can say yes — or no')}</h2>
          <p style={{ color: C.steel, fontSize: 15, lineHeight: 1.6, marginBottom: 24, textAlign: 'left' }}>
            {t('The red ghost is the same overhang from the rules overview: one cell rests on the ledge, three hang over open air ({pct}% of the contact footprint). Your opponent may say yes or no — here you see both answers, not just the happy path.', { pct: String(Math.round((fairPlayCheck.overhangRatio ?? 0) * 100)) })}
          </p>
          <div className="flex justify-start mb-4">
            <ContainerGrid filledCells={fairPlayDemoPhase === 'confirmed' ? new Set([...fairPlayDemo.filled, ...fairPlayDemo.ghost]) : fairPlayDemo.filled}
              rows={ROWS} cellSize={24}
              /* Sergey, 2026-12-03: the proposed 4-cell overhang must be visible in
                 the pending phase too — without it the board looked like a lone mono. */
              ghostCells={fairPlayDemoPhase === 'confirmed' ? undefined : fairPlayDemo.ghost}
              ghostValid={false} />
          </div>
          {fairPlayDemoPhase === 'pending' && (
            <>
              <div style={{ background: `${C.red}12`, border: `1px solid ${C.red}40`, padding: '14px 18px', marginBottom: 20, textAlign: 'left' }}>
                <code style={{ color: C.red, fontFamily: "'JetBrains Mono',monospace", fontSize: 13 }}>{fairPlayCheck.reason}</code>
              </div>
              <div className="flex justify-start gap-3">
                <button onClick={() => setFairPlayDemoPhase('confirmed')} style={{ background: C.green, color: C.graphite, fontWeight: 700, fontSize: 13, padding: '10px 20px', border: 'none', cursor: 'pointer' }}>{t('✓ Opponent confirms')}</button>
                <button onClick={() => setFairPlayDemoPhase('declined')} style={{ background: C.red, color: C.deck, fontWeight: 700, fontSize: 13, padding: '10px 20px', border: 'none', cursor: 'pointer' }}>{t('✗ Opponent declines')}</button>
              </div>
            </>
          )}
          {fairPlayDemoPhase === 'confirmed' && (
            <>
              <div style={{ background: `${C.green}12`, border: `1px solid ${C.green}40`, padding: '14px 18px', marginBottom: 20, textAlign: 'left' }}>
                <code style={{ color: C.green, fontFamily: "'JetBrains Mono',monospace", fontSize: 13 }}>{t('Placed — both players confirmed it.')}</code>
              </div>
              <p style={{ color: C.steel, fontSize: 14, textAlign: 'left', marginBottom: 20 }}>
                {t("In a real match, your opponent explicitly agrees to this exact placement before it's allowed — never automatic, never one-sided.")}
              </p>
              <div className="flex justify-start"><button onClick={() => setFairPlayDemoPhase('pending')} style={{ color: C.steelDim, border: `1px solid ${C.steelDim}40`, fontSize: 12, padding: '8px 14px', cursor: 'pointer' }} className="hover:text-deck transition-colors">{t('See the decline instead →')}</button></div>
            </>
          )}
          {fairPlayDemoPhase === 'declined' && (
            <>
              <div style={{ background: `${C.steelDim}12`, border: `1px solid ${C.steelDim}40`, padding: '14px 18px', marginBottom: 20, textAlign: 'left' }}>
                <code style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 13 }}>{t('Declined — nothing was placed.')}</code>
              </div>
              <p style={{ color: C.steel, fontSize: 14, textAlign: 'left', marginBottom: 20 }}>
                {t('Your opponent can also say no. Nothing is placed — you keep the figure and try somewhere else.')}
              </p>
              <div className="flex justify-start"><button onClick={() => setFairPlayDemoPhase('pending')} style={{ color: C.steelDim, border: `1px solid ${C.steelDim}40`, fontSize: 12, padding: '8px 14px', cursor: 'pointer' }} className="hover:text-deck transition-colors">{t('See the confirm instead →')}</button></div>
            </>
          )}
          <div className="flex justify-start mt-6">
            <button onClick={() => setTutStep(9)} style={{ background: C.blue, color: C.deck, fontWeight: 600, fontSize: 14, padding: '12px 28px', border: 'none', cursor: 'pointer' }}>{t('Next →')}</button>
          </div>
        </div>
      )}

      {mode === 'tutorial' && tutStep === 9 && (
        <div className="max-w-2xl mx-auto px-4 py-8">
          <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 12, marginBottom: 12, textAlign: 'left' }}>{t('STEP 10 OF 10 — HOW TO ACTUALLY WIN')}</p>
          <h2 style={{ color: C.deck, fontSize: 24, fontWeight: 700, marginBottom: 20, textAlign: 'left' }}>{t('A few things worth watching for')}</h2>
          <div style={{ color: C.steel, fontSize: 15, lineHeight: 1.9 }}>
            <p>{t('— Keep rows in play as long as possible — avoid creating dead cells.')}</p>
            <p>{t('— Hand your opponent the more awkward figure when you get to choose.')}</p>
            <p>{t('— Avoid building tall steps that cost you extra moves to fix later.')}</p>
            <p>{t('— Keep an eye on passability across the whole container.')}</p>
            <p>{t("— Don't leave narrow bottlenecks.")}</p>
            <p>{t('— The last request may not be repeated: the figure your opponent just asked you to place cannot be the one you ask them for next.')}</p>
          </div>
          <div className="flex justify-start mt-8">
            <button onClick={() => { void awardNoviceBadge(userId); onBadgeEarned?.(); setTutStep(10) }} style={{ background: C.blue, color: C.deck, fontWeight: 600, fontSize: 14, padding: '12px 28px', border: 'none', cursor: 'pointer' }}>{t('Finish tutorial →')}</button>
          </div>
        </div>
      )}

      {mode === 'tutorial' && tutStep === 10 && (
        <div className="max-w-2xl mx-auto px-4 py-8">
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: `${C.cyan}20`, border: `2px solid ${C.cyan}`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 0 20px', fontSize: 28 }}>🏅</div>
          <h2 style={{ color: C.deck, fontSize: 24, fontWeight: 700, marginBottom: 16 }}>{t('Your adventure at PuzzleStow has begun')}</h2>
          <p style={{ color: C.steel, fontSize: 15, lineHeight: 1.7, marginBottom: 20 }}>
            {t("A long but exciting and interesting road ahead. But the nearest goal is already in sight. Don't stop and go forward. Win ten times first, successfully pass the exam, and advance to the Lodar 15X10 level. Good luck in your promotion on the Lodar staircase!")}
          </p>
          <p style={{ color: C.steelDim, fontSize: 12, marginBottom: 28 }}>
            {t('«Новичок» badge earned — Practice is now unlocked.')}
          </p>
          <div className="flex flex-wrap gap-3 justify-start">
            <button onClick={startFreeMode} style={{ background: C.cyan, color: C.graphite, fontWeight: 700, fontSize: 14, padding: '12px 28px', border: 'none', cursor: 'pointer' }}>{t('Continue to free sandbox →')}</button>
            <button onClick={() => setPage('practice')} style={{ background: C.blue, color: C.deck, fontWeight: 700, fontSize: 14, padding: '12px 28px', border: 'none', cursor: 'pointer' }}>{t('Practice →')}</button>
          </div>
        </div>
      )}

      {mode === 'free' && (
        <>
          <div style={{ background: C.graphite2, borderBottom: `1px solid ${C.steelDim}20` }} className="px-4 md:px-6 py-3 flex items-center gap-3 flex-wrap">
            <span style={{ color: C.steelDim, fontSize: 11, fontFamily: "'JetBrains Mono',monospace" }}>{t('RULE HIGHLIGHTS:')}</span>
            {(Object.entries(ruleToggles) as [keyof typeof ruleToggles, boolean][]).map(([k, on]) => {
              const label = k === 'returnPath' ? t('Return Path') : t(k.charAt(0).toUpperCase() + k.slice(1))
              return (
                <button key={k} onClick={() => toggleRule(k)}
                  style={{ border: `1px solid ${on ? RULE_COLORS[k] : C.steelDim + 'a0'}`, background: on ? `${RULE_COLORS[k]}20` : 'transparent', color: on ? RULE_COLORS[k] : C.steel, fontSize: 11, fontFamily: "'JetBrains Mono',monospace", padding: '4px 12px', transition: 'all 0.15s' }}>
                  {label} {on ? '●' : '○'}
                </button>
              )
            })}
            <span style={{ width: 1, height: 18, background: C.steelDim + '50' }} />
            <button onClick={() => { clearContainer() }} data-testid="free-reset"
              style={{ color: C.red, border: `1px solid ${C.red}60`, background: 'transparent', fontSize: 11, fontFamily: "'JetBrains Mono',monospace", padding: '4px 12px' }}>{t('Reset session')}</button>
            <button onClick={saveFreeState} data-testid="free-save"
              style={{ color: C.steel, border: `1px solid ${C.steelDim}80`, background: 'transparent', fontSize: 11, fontFamily: "'JetBrains Mono',monospace", padding: '4px 12px' }}>{t('Save to file…')}</button>
            <button onClick={loadFreeState} data-testid="free-load"
              style={{ color: C.steel, border: `1px solid ${C.steelDim}80`, background: 'transparent', fontSize: 11, fontFamily: "'JetBrains Mono',monospace", padding: '4px 12px' }}>{t('Load from file…')}</button>
            {fileNotice && (
              <span data-testid="free-file-notice" style={{ color: C.cyan, fontSize: 11, fontFamily: "'JetBrains Mono',monospace" }}>{fileNotice}</span>
            )}
          </div>

          {/* Sergey, 2026-12-03: one uninterrupted row — container first, then the
              legend, the figure bank and the selected-figure controls. Narrow
              screens scroll horizontally rather than reflowing the panels below. */}
          <div className="ps-sandbox-row max-w-[1500px] mx-auto px-4 py-6 flex flex-nowrap gap-2 overflow-x-auto">
            <div data-panel="container" style={{ border: `1px solid ${C.steelDim}30`, background: C.graphite2 }} className="shrink-0 p-4 self-start">
              <div className="overflow-x-auto">
                <ContainerGrid filledCells={filled} rows={ROWS} showJKSeparator cellSize={36}
                  pieces={pieces} highlightCells={highlights}
                  highlightPiece={hoverHistoryFrame && hoverHistoryFrame.pieces.length
                    ? { cells: hoverHistoryFrame.pieces[hoverHistoryFrame.pieces.length - 1].cells }
                    : undefined}
                  onCellClick={handleCellClick}
                  onCellHover={(r, c) => setHoverCell({ r, c })} onCellLeave={() => setHoverCell(null)}
                  ghostCells={ghostCells} ghostValid={ghostValid} markCells={clickPoints} />
              </div>
              {message && <BoardMessage text={message} cellSize={36} />}
            </div>

            <div data-panel="legend" className="shrink-0 w-[210px]">
              <RuleHighlightsLegend />
            </div>
            <div data-panel="figures" className="shrink-0 w-[260px]">
              <FigureBankPanel title={t('MY FIGURES — ONE SET OF 27')} panelColor={C.steel} itemColor={C.cyan}
                onSelect={selectFigure} getStatus={(fig) => {
                  const used = usedFreeFigures.has(fig.id)
                  return { used, actionable: !used, hint: used ? t('(already placed in this session)') : '' }
                }} />
              <p data-testid="free-set-counter" style={{ color: freeRemaining === 0 ? C.cyan : C.steelDim, fontSize: 11, marginTop: 8, fontFamily: "'JetBrains Mono',monospace" }}>
                {freeRemaining === 0 ? t('The set is complete — all 27 figures are placed.') : t('{n} of 27 left', { n: String(freeRemaining) })}
              </p>
            </div>
            <div data-panel="selected" className="shrink-0 w-[240px]">
              {selectedFig ? (
                <div style={{ border: `1px solid ${C.cyan}40`, background: C.graphite2 }} className="p-5">
                  <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: 12 }}>{t('SELECTED — {label}', { label: selectedFig.label })}</p>
                    <div style={{ background: C.graphite, border: `1px solid ${C.cyan}22`, padding: 14 }} className="flex items-center justify-center mb-4">
                      <FigurePreview cells={orientations[rotIdx % orientations.length]} cardSize={80} color={C.cyan} cellPx={14} dots={selectedFig.dots} number={selectedFig.id} />
                    </div>
                    <FirstDotHint style={{ marginTop: -8, marginBottom: 12 }} />
                  {pointsNeeded === 1 && (
                    <div className="flex gap-2 mb-4">
                      {[0, 1, 2, 3].slice(0, orientations.length).map(i => (
                        <button key={i} onClick={() => setRotIdx(i)}
                          style={{ border: `1px solid ${rotIdx % orientations.length === i ? C.cyan : C.steelDim + '50'}`, background: rotIdx % orientations.length === i ? `${C.cyan}18` : 'transparent', color: rotIdx % orientations.length === i ? C.cyan : C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, padding: '4px 10px' }}>{i * 90}°</button>
                      ))}
                    </div>
                  )}
                  <p style={{ color: C.steelDim, fontSize: 11, marginBottom: 8 }}>
                    {t('Click {what} on the container.', { what: pointsNeeded === 2 ? t('the red dot first, then the second dot') : t('a cell') })}
                  </p>
                  {notation && <code style={{ color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13, display: 'block', marginBottom: 12 }}>{notation}</code>}
                  <div className="flex gap-2">
                    <button onClick={() => place()} disabled={clickPoints.length < pointsNeeded}
                      style={{ background: clickPoints.length >= pointsNeeded ? C.cyan : C.steelDim, color: C.graphite, fontWeight: 700, fontSize: 12, padding: '8px 16px', border: 'none', flex: 1, cursor: clickPoints.length >= pointsNeeded ? 'pointer' : 'default' }}>{t('Place')}</button>
                    <button onClick={() => selectFigure(selectedFig)} style={{ color: C.steelDim, border: `1px solid ${C.steelDim}40`, fontSize: 12, padding: '8px 12px' }}>{t('Reset points')}</button>
                  </div>
                </div>
              ) : (
                <div style={{ border: `1px solid ${C.steelDim}30`, background: C.graphite2 }} className="p-5">
                  <p style={{ color: C.steelDim, fontSize: 13 }}>{t('Pick a figure in the list to the left to start placing.')}</p>
                </div>
              )}
            </div>
          </div>

          <div className="max-w-[1500px] mx-auto px-4 pb-8" data-panel="history">
            <div style={{ border: `1px solid ${C.steelDim}30`, background: C.graphite2 }} className="p-4">
              <div className="flex items-center gap-3 flex-wrap">
                <span style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{t('HISTORY')}</span>
                <button onClick={() => gotoFreeFrame(0)} disabled={freeIndex === 0}
                  style={{ color: C.steel, border: `1px solid ${C.steelDim}50`, background: 'transparent', fontSize: 11, padding: '4px 10px' }}>{t('Start')}</button>
                <button onClick={() => gotoFreeFrame(freeIndex - 1)} disabled={freeIndex === 0}
                  data-testid="free-undo"
                  style={{ color: C.steel, border: `1px solid ${C.steelDim}50`, background: 'transparent', fontSize: 11, padding: '4px 10px' }}>{t('Undo')}</button>
                <button onClick={() => gotoFreeFrame(freeIndex + 1)} disabled={freeIndex >= freeFrames.length - 1}
                  style={{ color: C.steel, border: `1px solid ${C.steelDim}50`, background: 'transparent', fontSize: 11, padding: '4px 10px' }}>{t('Redo')}</button>
                <select value={freeIndex} onChange={(event) => gotoFreeFrame(Number(event.target.value))} data-testid="free-history-select"
                  style={{ background: C.graphite, color: C.deck, border: `1px solid ${C.steelDim}50`, fontSize: 12, padding: '4px 8px' }}>
                  {freeFrames.map((frame, index) => (
                    <option key={frame.seq} value={index}>{frame.seq === 0 ? t('Start') : t('Move {seq}: {notation}', { seq: String(frame.seq), notation: frame.notation })}</option>
                  ))}
                </select>
                <span style={{ color: C.steelDim, fontSize: 11 }}>{t('{current} of {total}', { current: String(freeIndex), total: String(freeFrames.length - 1) })}</span>
              </div>
              <p style={{ color: C.steel, fontSize: 12, marginTop: 10 }}>
                {freeIndex === 0 ? t('No moves yet — pick a figure and place it.') : t('Last move: {label} — {notation}', { label: freeFrames[freeIndex].figLabel, notation: freeFrames[freeIndex].notation })}
              </p>
              {freeFrames.length > 1 && (
                <div className="flex gap-1 flex-wrap max-h-24 overflow-y-auto mt-2" data-testid="free-history-list">
                  {freeFrames.map((frame, index) => (
                    <button key={frame.seq} type="button" onClick={() => gotoFreeFrame(index)}
                      onMouseEnter={() => setHoverHistoryIndex(index)}
                      onMouseLeave={() => setHoverHistoryIndex(null)}
                      data-testid={`free-history-move-${frame.seq}`}
                      style={{ color: index === freeIndex ? C.graphite : C.steel, background: hoverHistoryIndex === index ? `${C.cyan}30` : index === freeIndex ? C.cyan : 'transparent',
                        border: `1px solid ${hoverHistoryIndex === index || index === freeIndex ? C.cyan : `${C.steelDim}50`}`,
                        fontFamily: "'JetBrains Mono',monospace", fontSize: 11, padding: '3px 8px' }}>
                      {frame.seq === 0 ? t('Start') : `${frame.seq} ${frame.notation}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
