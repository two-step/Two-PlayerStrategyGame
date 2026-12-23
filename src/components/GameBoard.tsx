import { type CSSProperties, useState, useMemo } from 'react'
import { useLang } from '../lib/I18nContext'
import { C } from '../lib/palette'
import { type Cells, type Figure, FIGURES } from '../lib/figures'
import { pickLabelCellIdx } from '../lib/figureGeometry'
import { formatLoadList } from '../lib/loadList'
import { type ScorePanelIdentity } from '../lib/playerIdentity'
import { TIERS } from '../lib/tiers'
import {
  CONTAINER_COLS as COLS,
  CONTAINER_ROW_GUTTER as RL,
  CONTAINER_BOTTOM_GUTTER as BH,
} from '../lib/boardLayout'

// ── First-dot convention ─────────────────────────────────────────────────────
// dot1 is the LEFT dot of the figure in its original position, and it is the
// point the loader clicks/places first. Red everywhere, on every figure drawing
// (screen, board hover and PDF), so the order can never be misread.
/** Shared FirstDotHint used by the extracted pages. */
export function FirstDotHint({ style }: { style?: CSSProperties }) {
  const { t } = useLang()
  return (
    <p style={{ color: C.steelDim, fontSize: 10, lineHeight: 1.4, marginTop: 6, ...style }}>
      <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: C.red, marginRight: 6 }} />
      {t('Red dot = first point (left in the original figure)')}
    </p>
  )
}

// ── FigurePreview — uniform CELL_PX across all figures ───────────────────────
const CELL_PX = 14

/** Shared FigurePreview used by the extracted pages. */
export function FigurePreview({ cells, cardSize = 72, color = C.cyan, cellPx = CELL_PX, dots = [], number, showNumber = true, responsive = false }: {
  cells: Cells; cardSize?: number; color?: string; cellPx?: number; dots?: number[]; number?: number | string; showNumber?: boolean; responsive?: boolean
}) {
  if (!cells.length) return null
  const rows = cells.map(([r]) => r), cols = cells.map(([, c]) => c)
  const minR = Math.min(...rows), maxR = Math.max(...rows)
  const minC = Math.min(...cols), maxC = Math.max(...cols)
  const numR = maxR - minR + 1, numC = maxC - minC + 1
  // Never let a wide/tall figure overflow its card — shrink to fit, but never enlarge
  // past the caller's requested cellPx (fixes F04/F05/F26/F27 clipping their own number/cells).
  const fitCellPx = Math.min(cellPx, cardSize / Math.max(numR, numC))
  const figW = numC * fitCellPx, figH = numR * fitCellPx
  const ox = (cardSize - figW) / 2, oy = (cardSize - figH) / 2
  const dotSet = new Set(dots)
  const firstDot = dots[0]
  const dotR = Math.max(1, fitCellPx * 0.13)
  // Part L — every figure carries its number and reference dot(s) on the shape itself
  // (source: otgruzka_figures.json id + reference_dots), not just as a caption beside it.
  const fontSize = Math.max(6, Math.min(fitCellPx * 0.6, 11))
  const canShowNumber = showNumber && number != null && fitCellPx * Math.min(numR, numC) >= 8
  // Part L follow-up: put the number in a cell that isn't a reference dot, as close to
  // the shape's center as possible, instead of pinning it to the card's top-left corner —
  // avoids the number sitting on top of a dot or clipping off a small/odd-shaped figure.
  const labelIdx = canShowNumber ? pickLabelCellIdx(cells, dots) : 0
  const [labelR, labelC] = cells[labelIdx]
  const numX = ox + (labelC - minC) * fitCellPx + fitCellPx / 2
  const numY = oy + (labelR - minR) * fitCellPx + fitCellPx / 2
  return (
    <svg
      {...(responsive
        ? { viewBox: `0 0 ${cardSize} ${cardSize}`, preserveAspectRatio: 'xMidYMid meet', style: { display: 'block', width: '100%', height: '100%' } }
        : { width: cardSize, height: cardSize, style: { display: 'block', flexShrink: 0 } })}
    >
      {cells.map(([r, c], i) => (
        <rect key={i}
          x={ox + (c - minC) * fitCellPx + 0.75} y={oy + (r - minR) * fitCellPx + 0.75}
          width={fitCellPx - 1.5} height={fitCellPx - 1.5}
          fill={`${color}18`} stroke={color} strokeWidth={1.5} rx={0} />
      ))}
      {cells.map(([r, c], i) => dotSet.has(i) ? (
        <circle key={`dot-${i}`}
          cx={ox + (c - minC) * fitCellPx + fitCellPx / 2}
          cy={oy + (r - minR) * fitCellPx + fitCellPx / 2}
          r={i === firstDot ? Math.max(1.5, dotR * 1.15) : dotR}
          fill={i === firstDot ? C.red : color}
          stroke={i === firstDot ? C.deck : 'none'}
          strokeWidth={i === firstDot ? Math.max(0.4, dotR * 0.25) : 0} />
      ) : null)}
      {canShowNumber && (
        <text x={numX} y={numY} textAnchor="middle" dominantBaseline="central"
          fontFamily="'JetBrains Mono',monospace" fontSize={fontSize} fontWeight={700}
          fill={C.deck} style={{ paintOrder: 'stroke', stroke: C.graphite, strokeWidth: Math.max(1, fontSize * 0.12) }}>
          {number}
        </text>
      )}
    </svg>
  )
}

// ── Container Grid — Part F: outline-first placed cells ──────────────────────
// Columns 0–14 labeled bottom; rows A–(J|K) labeled right; A = bottom row.
// highlightCells: "r,c" → CSS color overlay for rule visualizations.
const ROW_LABELS = 'ABCDEFGHIJK'

// Long engine messages (fair-play protocol, rule violations) used to stretch the
// container panel to the full text length and push the whole row into a horizontal
// scroll — Sergey, 2026-12-04. Wrap them to the board width instead, so the picture
// never breaks: the panel stays exactly as wide as the grid it holds.
/** Shared BoardMessage used by the extracted pages. */
export function BoardMessage({ text, cellSize }: { text: string; cellSize: number }) {
  return (
    <p style={{
      color: C.red, fontSize: 13, marginTop: 10,
      maxWidth: 15 * cellSize + 26, // 15 columns + the row-label gutter, same as ContainerGrid
      whiteSpace: 'normal', overflowWrap: 'anywhere', wordBreak: 'break-word',
    }}>{text}</p>
  )
}

// Sergey, 2026-12-14: the abbreviated list of loads under each container —
// figure ids in placement order, comma-separated, exactly as the Telegram bot
// prints them after its localized "Загрузки:" caption.
/** Shared LoadLine used by the extracted pages. */
export function LoadLine({ ids, testId }: { ids: readonly (number | string)[]; testId: string }) {
  const { t } = useLang()
  if (ids.length === 0) return null
  return (
    <div data-testid={testId}
      style={{ color: C.steel, fontFamily: "'JetBrains Mono', monospace", fontSize: 11, marginTop: 6, overflowWrap: 'anywhere' }}>
      <strong style={{ color: C.cyan, fontWeight: 700 }}>{t('Loads:')}</strong> {formatLoadList(ids)}
    </div>
  )
}

/** Shared ContainerGrid used by the extracted pages. */
export function ContainerGrid({
  filledCells, closedRows = new Set(), closedCols = new Set(), deadCells = new Set<string>(), cellSize = 22,
  rows = 11, showJKSeparator = false,
  highlightCells = new Map<string, string>(),
  onCellClick,
  onCellHover,
  onCellLeave,
  pieces = [],
  highlightPiece,
  ghostCells,
  ghostValid = true,
  markCells,
}: {
  filledCells: Set<string>; closedRows?: Set<number>; closedCols?: Set<number>; deadCells?: Set<string>; cellSize?: number
  rows?: number; showJKSeparator?: boolean
  highlightCells?: Map<string, string>
  onCellClick?: (r: number, c: number) => void
  // Live hover tracking so the caller can preview where the SECOND click of a two-point
  // placement would land (dynamically outlined, red if that orientation is illegal) before
  // the player commits to the click — "первая точка задаёт относительно чего идёт поворот".
  onCellHover?: (r: number, c: number) => void
  onCellLeave?: () => void
  // Placed pieces to number+dot on the board (TO_DO item 8 follow-up): dotIdx are
  // indices into `cells`, same convention as Figure.dots / FigurePreview's `dots`.
  pieces?: { id: number | string; cells: Cells; dotIdx: number[] }[]
  // Highlight a placed figure driven by hovering its move in the history/log, using
  // the same footprint + reference-dot treatment as hovering the figure on the board.
  highlightPiece?: { cells: Cells; dotIdx?: number[] }
  // Faint dashed outline of where a click-to-place selection would land (item 8 follow-up).
  ghostCells?: Set<string>
  // Whether that outline represents a placement that would actually pass checkPlacement —
  // false renders it in red instead of cyan, so an erroneous click-selection reads as invalid.
  ghostValid?: boolean
  // Small filled dots marking the cell(s) the player has clicked so far, before the
  // second point (or confirmation) completes the placement.
  markCells?: { r: number; c: number }[]
}) {
  const W = COLS * cellSize + RL, H = rows * cellSize + BH
  const labelFor = (r: number) => ROW_LABELS[rows - 1 - r]

  // Reference dots used to sit on every placed piece permanently — Sergey, 2026-09-08:
  // "точки из контейнера убираем, как лишний, ломающий картинку элемент" (remove them,
  // they clutter the board once a few pieces are down). They're still needed to read a
  // piece's orientation, so instead of always-on they now surface only on hover: "при
  // наведении на установленную в контейнере фигуру подсвечивать её расположение с
  // указанием точек" (hovering a placed figure highlights its footprint and reveals its
  // dots). The number label is unaffected — only the dots were the complaint.
  const [hoveredPieceIdx, setHoveredPieceIdx] = useState<number | null>(null)
  const pieceIdxByCell = useMemo(() => {
    const m = new Map<string, number>()
    pieces.forEach((p, pi) => p.cells.forEach(([r, c]) => m.set(`${r},${c}`, pi)))
    return m
  }, [pieces])
  // Canonical key of the figure highlighted from a move log; matched against placed
  // pieces so hovering a log row lights up that exact figure (with dots), not just its cells.
  const highlightPieceKey = highlightPiece?.cells.length
    ? highlightPiece.cells.map(([r, c]) => `${r},${c}`).sort().join('|')
    : null

  return (
    <svg width={W} height={H}
      style={{ fontFamily: "'JetBrains Mono', monospace", display: 'block', cursor: onCellClick ? 'crosshair' : 'default' }}>
      {Array.from({ length: rows }, (_, r) =>
        Array.from({ length: COLS }, (_, c) => {
          const key = `${r},${c}`
          const filled = filledCells.has(key)
          const dead = deadCells.has(key)
          // A row OR column that's fully occupied (real cargo, or a dead/X cell — see
          // computeDeadCells) closes. TO_DO.docx fix: columns used to never be checked.
          const closed = closedRows.has(r) || closedCols.has(c)
          const entry = r === rows - 1 && c === 0
          const hColor = highlightCells.get(key)

          // Outline-first: thin stroke, near-transparent fill (Part F fix)
          const fill = closed && (filled || dead) ? `${C.green}22`
            : filled ? `${C.blue}18`
            : dead ? `${C.red}14`
            : entry ? `${C.cyan}18`
            : 'transparent'
          const stroke = closed && (filled || dead) ? C.green
            : filled ? C.blue
            : dead ? `${C.red}90`
            : entry ? C.cyan
            : `${C.cyan}18`
          const sw = filled || dead ? 1.5 : 0.5

          return (
            <g key={key}
              // Touch screens have no hover: a tap on a placed piece must reveal its
              // reference dots too, not just a mouse pointer passing over it (2026-11-30).
              onClick={() => { onCellClick?.(r, c); setHoveredPieceIdx(pieceIdxByCell.get(key) ?? null) }}
              onMouseEnter={() => { onCellHover?.(r, c); setHoveredPieceIdx(pieceIdxByCell.get(key) ?? null) }}
              onMouseLeave={() => { onCellLeave?.(); setHoveredPieceIdx(null) }}>
              <rect x={c * cellSize + 0.5} y={r * cellSize + 0.5}
                width={cellSize - 1} height={cellSize - 1}
                fill={fill} stroke={stroke} strokeWidth={sw} />
              {hColor && (
                <rect x={c * cellSize + 1} y={r * cellSize + 1}
                  width={cellSize - 2} height={cellSize - 2}
                  fill={hColor} />
              )}
              {dead && (
                <text x={c * cellSize + cellSize / 2} y={r * cellSize + cellSize / 2}
                  textAnchor="middle" dominantBaseline="central" pointerEvents="none"
                  fontFamily="'JetBrains Mono',monospace" fontWeight={700}
                  fontSize={Math.max(7, cellSize * 0.5)} fill={closed ? C.green : C.red}>
                  X
                </text>
              )}
            </g>
          )
        })
      )}
      {pieces.map((p, pi) => {
        if (!p.cells.length) return null
        const pieceKey = p.cells.map(([r, c]) => `${r},${c}`).sort().join('|')
        const hovered = pi === hoveredPieceIdx || (highlightPieceKey !== null && pieceKey === highlightPieceKey)
        const dotSet = new Set(p.dotIdx)
        const labelIdx = pickLabelCellIdx(p.cells, p.dotIdx)
        const [lr, lc] = p.cells[labelIdx]
        const fontSize = Math.max(8, Math.min(cellSize * 0.5, 12))
        return (
          <g key={`piece-${p.id}-${pi}`} pointerEvents="none">
            {hovered && p.cells.map(([r, c], i) => (
              <rect key={`ph-${i}`} data-testid="piece-highlight" x={c * cellSize + 1} y={r * cellSize + 1}
                width={cellSize - 2} height={cellSize - 2}
                fill={`${C.cyan}30`} stroke={C.cyan} strokeWidth={1.5} />
            ))}
            {hovered && p.cells.map(([r, c], i) => dotSet.has(i) ? (
              <circle key={`pd-${i}`} cx={c * cellSize + cellSize / 2} cy={r * cellSize + cellSize / 2}
                r={i === p.dotIdx[0] ? Math.max(2, cellSize * 0.13) : Math.max(1.5, cellSize * 0.11)}
                fill={i === p.dotIdx[0] ? C.red : C.deck}
                stroke={i === p.dotIdx[0] ? C.deck : 'none'}
                strokeWidth={i === p.dotIdx[0] ? 0.5 : 0} />
            ) : null)}
            <text x={lc * cellSize + cellSize / 2} y={lr * cellSize + cellSize / 2}
              textAnchor="middle" dominantBaseline="central"
              fontFamily="'JetBrains Mono',monospace" fontWeight={700} fontSize={fontSize}
              fill={C.deck} style={{ paintOrder: 'stroke', stroke: C.graphite, strokeWidth: fontSize * 0.32 }}>
              {p.id}
            </text>
          </g>
        )
      })}
      {ghostCells && Array.from(ghostCells).map(key => {
        const [r, c] = key.split(',').map(Number)
        const ghostColor = ghostValid ? C.cyan : C.red
        return (
          <rect key={`ghost-${key}`} x={c * cellSize + 1.5} y={r * cellSize + 1.5}
            width={cellSize - 3} height={cellSize - 3}
            fill="none" stroke={ghostColor} strokeWidth={1.25} strokeDasharray="3 2" opacity={0.6}
            pointerEvents="none" />
        )
      })}
      {markCells?.map((p, i) => (
        <circle key={`mark-${i}`} cx={p.c * cellSize + cellSize / 2} cy={p.r * cellSize + cellSize / 2}
          r={Math.max(2, cellSize * 0.16)} fill={i === 0 ? C.red : C.cyan} opacity={0.9} pointerEvents="none" />
      ))}
      {showJKSeparator && rows === 11 && (
        <line x1={0} y1={cellSize} x2={COLS * cellSize} y2={cellSize}
          stroke={C.cyan} strokeWidth={2} strokeDasharray="4 3" opacity={0.7} />
      )}
      <circle cx={cellSize / 2} cy={(rows - 1) * cellSize + cellSize / 2} r={2.5} fill={C.cyan} />
      {Array.from({ length: rows }, (_, r) => (
        <text key={r} x={COLS * cellSize + 5} y={r * cellSize + cellSize / 2 + 3}
          textAnchor="start" fontSize={8} fill={r === rows - 1 ? C.cyan : C.steelDim}>
          {labelFor(r)}
        </text>
      ))}
      {Array.from({ length: COLS }, (_, c) => (
        <text key={c} x={c * cellSize + cellSize / 2} y={rows * cellSize + BH - 5}
          textAnchor="middle" fontSize={8} fill={C.steelDim}>{c}</text>
      ))}
    </svg>
  )
}

// ── Score panel — head-to-head "mine:theirs" closed-lines score, shown to the right of
// the corresponding container (TO_DO.docx, 2026-09-08: "если у одного 1:0 ... то у
// другого счёт 0:1" — each container's panel reads from its own side, so YOUR CONTAINER
// shows you:opponent and OPPONENT CONTAINER shows opponent:you, not two independent
// counters). `breakdown` is this side's own rows-vs-columns split.
const SCORE_AVATAR_PX = 44
const SCORE_IDENTITY_PX = 126
const SCORE_IDENTITY_COMPACT_PX = 104

/** Avatar circle shared by the player's and the bot's score-panel identity. */
function ScoreAvatar({ identity, color, compact }: { identity: ScorePanelIdentity; color: string; compact?: boolean }) {
  const px = compact ? 34 : SCORE_AVATAR_PX
  const svg = compact ? 24 : 32
  return (
    <div style={{
      width: px, height: px, borderRadius: '50%', overflow: 'hidden',
      background: C.graphite, border: `1px solid ${color}70`, display: 'flex',
      alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    }}>
      {identity.avatarUrl
        ? <img src={identity.avatarUrl} alt={identity.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : <svg width={svg} height={svg} viewBox="0 0 48 48" fill="none" role="img" aria-label={identity.name}>
            <circle cx={24} cy={17} r={8} fill={C.steelDim} />
            <path d="M8 44c0-9.5 7-15 16-15s16 5.5 16 15" fill={C.steelDim} />
          </svg>}
    </div>
  )
}

/** Avatar + nickname + qualification + PvP W/L block above a side's game statistics. */
function ScoreIdentity({ identity, color, compact }: { identity: ScorePanelIdentity; color: string; compact?: boolean }) {
  const { t } = useLang()
  const tier = identity.qualification ? TIERS.find((candidate) => candidate.name === identity.qualification) : undefined
  const hasRecord = identity.wins != null && identity.losses != null
  return (
    <>
      <ScoreAvatar identity={identity} color={color} compact={compact} />
      <span title={identity.name} style={{
        color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 9, fontWeight: 700,
        maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>{identity.name}</span>
      {tier && (
        <span data-testid={`identity-qualification-${identity.name}`} title={tier.name}
          style={{ color: tier.color, fontFamily: "'JetBrains Mono',monospace", fontSize: 8, fontWeight: 700,
            maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {compact ? tier.abbr : tier.name}
        </span>
      )}
      {hasRecord && (
        <span data-testid={`identity-record-${identity.name}`}
          title={`${t('Wins')}: ${identity.wins} · ${t('Losses')}: ${identity.losses}`}
          style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 8, whiteSpace: 'nowrap' }}>
          <span style={{ color: C.green }}>W {identity.wins}</span>
          {' · '}
          <span style={{ color: C.red }}>L {identity.losses}</span>
        </span>
      )}
      <span aria-hidden="true" style={{ width: '100%', height: 1, background: `${color}30` }} />
    </>
  )
}

/**
 * Shared ScorePanel used by the extracted pages: head-to-head closed-lines score
 * plus that side's row/column breakdown. When `identity` is supplied (Dev/Test),
 * the avatar and nickname sit above the statistics.
 * Preconditions: counts and breakdown come from the live/ended match state.
 * Postconditions: reads "mine:theirs" from the corresponding container's side.
 * Invariants: no identity renders for variants that do not pass one.
 */
export function ScorePanel({
  myClosed, oppClosed, breakdown, color = C.green, identity, testId, compactIdentity,
}: {
  myClosed: number
  oppClosed: number
  breakdown: string
  color?: string
  identity?: ScorePanelIdentity
  testId?: string
  compactIdentity?: boolean
}) {
  const { t } = useLang()
  const identityWidth = identity ? (compactIdentity ? SCORE_IDENTITY_COMPACT_PX : SCORE_IDENTITY_PX) : 60
  return (
    <div data-testid={testId} style={{
      border: `1px solid ${color}35`, background: `${color}10`,
      minWidth: identityWidth, width: identity ? identityWidth : undefined,
    }} className="p-2 flex flex-col items-center justify-center gap-1 shrink-0 self-stretch">
      {identity && <ScoreIdentity identity={identity} color={color} compact={compactIdentity} />}
      <span style={{ color, fontFamily: "'JetBrains Mono',monospace", fontSize: 9, letterSpacing: '0.05em' }}>{t('SCORE')}</span>
      <span style={{ color, fontFamily: "'JetBrains Mono',monospace", fontSize: 22, fontWeight: 700, lineHeight: 1 }}>{myClosed}:{oppClosed}</span>
      <span style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 9 }}>{breakdown}</span>
    </div>
  )
}

// ── Figure bank panel — one shared renderer for both "OPPONENT FIGURES" (view-only) and
// "MY FIGURES" (clickable) in the dev/test page, so the used/dimmed/actionable styling for
// all 27 figures lives in exactly one place instead of two copies that could drift apart.
const FIGURE_BANK_WIDTH_CLASS = 'lg:w-[260px] lg:shrink-0'

/** Shared FigureBankPanel used by the extracted pages. */
export function FigureBankPanel({
  title, panelColor, itemColor, onSelect, getStatus, compact = false,
}: {
  title: string
  panelColor: string
  itemColor: string
  // Present only for a clickable bank (e.g. MY FIGURES); a view-only bank (OPPONENT FIGURES)
  // omits it and every figure renders as a plain, non-interactive swatch.
  onSelect?: (fig: Figure) => void
  getStatus: (fig: Figure) => { used: boolean; actionable: boolean; hint: string }
  compact?: boolean
}) {
  return (
    <div style={{ border: `1px solid ${panelColor}30`, background: C.graphite2 }} className={`${compact ? 'p-2' : 'p-4'} ${FIGURE_BANK_WIDTH_CLASS}`}>
      <p style={{ color: panelColor, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, marginBottom: compact ? 6 : 10 }}>{title}</p>
      <FirstDotHint style={{ marginTop: 0, marginBottom: compact ? 4 : 8 }} />
      <div className={`flex flex-wrap ${compact ? 'gap-1' : 'gap-2'}`}>
        {FIGURES.map(fig => {
          const { used, actionable, hint } = getStatus(fig)
          const color = used ? C.steelDim : actionable ? itemColor : C.steelDim
          const style: CSSProperties = {
            border: `1px solid ${used ? C.steelDim + '30' : actionable ? itemColor + '40' : C.steelDim + '40'}`,
            background: used ? C.graphite : 'transparent',
            opacity: used ? 0.25 : actionable ? 1 : 0.4,
          }
          const preview = <FigurePreview cells={fig.cells} cardSize={compact ? 26 : 32} color={color} cellPx={compact ? 5 : 6} dots={fig.dots} showNumber={false} />
          const title_ = `${fig.label} ${fig.name}${hint ? ' ' + hint : ''}`
          return onSelect ? (
            <button key={fig.id} title={title_} onClick={actionable ? () => onSelect(fig) : undefined}
              disabled={!actionable} style={{ ...style, cursor: actionable ? 'pointer' : 'default' }}>
              {preview}
            </button>
          ) : (
            <div key={fig.id} title={title_} style={style}>{preview}</div>
          )
        })}
      </div>
    </div>
  )
}
