import * as rules from '../../engine/rules.ts'
import { sha256Label } from './canonical.ts'
import { FIGURES_V1, FIGURE_SET_ID, figureById, figureSetHash } from './figures.ts'
import type {
  Cell,
  CreateMatchMeta,
  ExportFormat,
  FigureDefinition,
  MatchMove,
  MatchRecord,
  MoveInput,
  MoveTiming,
  ReplayOptions,
  ReplayResult,
  Scope,
  Snapshot,
  VerifyOptions,
  VerifyResult,
} from './types.ts'
import { assertNoDuplicateKeys, validateRecord } from './validate.ts'

const HASH_LENGTH = 64

const now = (): string => new Date().toISOString()

function newUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const value = Math.floor(Math.random() * 16)
    return (char === 'x' ? value : (value & 0x3) | 0x8).toString(16)
  })
}

function baseOf(record: MatchRecord): Record<string, unknown> {
  const base: Record<string, unknown> = { ...record }
  delete base.checksum
  delete base.digest
  return base
}

function digestBaseOf(record: MatchRecord): Record<string, unknown> {
  const base = baseOf(record)
  delete base.createdAt
  delete base.updatedAt
  return base
}

function finalize(record: MatchRecord): MatchRecord {
  return {
    ...record,
    checksum: sha256Label(baseOf(record)),
    digest: sha256Label(digestBaseOf(record)),
  }
}

function asEngineFigure(figure: FigureDefinition): rules.FigureDef {
  return {
    id: figure.id,
    name: `Figure-${figure.id}`,
    label: `F${String(figure.id).padStart(2, '0')}`,
    size: figure.cells.length,
    cells: figure.cells.map(([r, c]) => [r, c] as Cell),
    dots: [...figure.dots],
  }
}

function sortCells(cells: Cell[]): Cell[] {
  return [...cells].sort((a, b) => a[0] - b[0] || a[1] - b[1])
}

function sortKeys(keys: string[]): string[] {
  return [...keys].sort((a, b) => {
    const [ar, ac] = a.split(',').map(Number)
    const [br, bc] = b.split(',').map(Number)
    return ar - br || ac - bc
  })
}

function resolvePlacement(figure: FigureDefinition, dots: Cell[]) {
  const def = asEngineFigure(figure)
  const points = dots.map(([r, c]) => ({ r, c }))
  return points.length > 1
    ? rules.computePlacementFromDots(def, points)
    : rules.computePlacementFromAnchor(def, 0, points[0])
}

/** Canonical response time: two integer think intervals (format v1 §6). */
export function canonicalResponseMs(timing: MoveTiming): number {
  const t0 = Date.parse(timing.requestedAt)
  const t1 = Date.parse(timing.answeredAt)
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 < t0) {
    throw new Error('matchlog: requestedAt/answeredAt must be ordered ISO timestamps')
  }
  if (!timing.qualification) {
    const expected = t1 - t0
    if (timing.responseMs !== expected) {
      throw new Error(`matchlog: responseMs must be ${expected} for a non-qualification move`)
    }
    return expected
  }
  if (!timing.responseRequestedAt || !timing.responseAnsweredAt) {
    throw new Error('matchlog: qualification moves need both response timestamps')
  }
  const t2 = Date.parse(timing.responseRequestedAt)
  const t3 = Date.parse(timing.responseAnsweredAt)
  if (!Number.isFinite(t2) || !Number.isFinite(t3) || t2 < t1 || t3 < t2) {
    throw new Error('matchlog: response timestamps must be non-decreasing')
  }
  const expected = t1 - t0 + (t3 - t2)
  if (timing.responseMs !== expected) {
    throw new Error(`matchlog: responseMs must be ${expected} (two think intervals)`)
  }
  return expected
}

/** A fresh empty `full` record with canonical hashes. */
export function createMatch(meta: CreateMatchMeta = {}): MatchRecord {
  const createdAt = meta.createdAt ?? now()
  const record: MatchRecord = {
    format: 'puzzlestow-match',
    version: 1,
    id: meta.id ?? newUuid(),
    createdAt,
    updatedAt: createdAt,
    board: { rows: 11, cols: 15, mode: meta.mode ?? 'sandbox', entry: 'A0', bottomRow: 'A' },
    figureSet: meta.figureSet ?? { id: FIGURE_SET_ID, hash: figureSetHash() },
    scope: 'full',
    moves: [],
    checksum: '',
    digest: '',
  }
  return finalize(record)
}

/** Walk a record through the same engine legality gate used by live play. */
export function replay(record: MatchRecord, options: ReplayOptions = {}): ReplayResult {
  const figures = options.figures ?? FIGURES_V1
  const cells = new Set<string>()
  const usedFigures = new Set<number>()
  const errors: string[] = []
  if (!validateRecord(record, errors)) throw new Error(`matchlog.replay: invalid record: ${errors.join('; ')}`)
  if (record.scope !== 'full') throw new Error('matchlog.replay: full replay requires scope: full')

  const beforeBySeq = new Map<number, Set<string>>()
  for (const move of record.moves) {
    if (usedFigures.has(move.fig)) throw new Error(`matchlog.replay: figure ${move.fig} used twice at seq ${move.seq}`)
    usedFigures.add(move.fig)
    const figure = figureById(move.fig, figures)
    const parsed = rules.parseNotation(move.notation, record.board.rows)
    if ('error' in parsed) throw new Error(`matchlog.replay: bad notation at seq ${move.seq}: ${parsed.error}`)
    if (parsed.figureId !== move.fig) throw new Error(`matchlog.replay: notation figure mismatch at seq ${move.seq}`)
    const points = move.dots.map(([r, c]) => ({ r, c }))
    if (JSON.stringify(points) !== JSON.stringify(parsed.points)) {
      throw new Error(`matchlog.replay: notation dots mismatch at seq ${move.seq}`)
    }
    const resolved = resolvePlacement(figure, move.dots)
    if (!resolved) throw new Error(`matchlog.replay: no placement from dots at seq ${move.seq}`)
    const resolvedSorted = sortCells(resolved.map(([r, c]) => [r, c] as Cell))
    if (JSON.stringify(resolvedSorted) !== JSON.stringify(sortCells(move.cells))) {
      throw new Error(`matchlog.replay: cells do not match notation at seq ${move.seq}`)
    }
    canonicalResponseMs(move.timing)

    if (!options.structuralOnly) {
      const before = new Set(cells)
      const deadBefore = rules.computeDeadCells(cells, record.board.rows).size
      const check = rules.checkPlacement(resolved, cells, record.board.rows, move.result.fairPlay)
      if (!check.ok) throw new Error(`matchlog.replay: illegal move ${move.seq}: ${check.reason ?? 'rejected'}`)
      resolved.forEach(([r, c]) => cells.add(rules.cellKey(r, c)))
      const deadAfter = rules.computeDeadCells(cells, record.board.rows).size
      const expected = {
        ok: true,
        overhangPermille: Math.round((check.overhangRatio ?? 0) * 1000),
        fairPlay: move.result.fairPlay,
        newDead: deadAfter - deadBefore,
        sealsExit: Boolean(check.sealsExit),
      }
      for (const [key, value] of Object.entries(expected)) {
        if (move.result[key as keyof typeof expected] !== value) {
          throw new Error(`matchlog.replay: result.${key} mismatch at seq ${move.seq}`)
        }
      }
      const snapshot = sortKeys([...cells])
      if (JSON.stringify(snapshot) !== JSON.stringify(move.snapshotAfter)) {
        throw new Error(`matchlog.replay: snapshotAfter mismatch at seq ${move.seq}`)
      }
      beforeBySeq.set(move.seq, before)
    } else {
      resolved.forEach(([r, c]) => cells.add(rules.cellKey(r, c)))
    }
  }
  return { cells, usedFigures, lastSeq: record.moves.length ? record.moves[record.moves.length - 1].seq : 0 }
}

/** Append a freshly decided move to a `full` record; returns a new record. */
export function appendMove(record: MatchRecord, input: MoveInput, options: ReplayOptions = {}): MatchRecord {
  if (record.scope !== 'full') throw new Error('matchlog.appendMove: append only to a full record')
  const figures = options.figures ?? FIGURES_V1
  const figure = figureById(input.fig, figures)
  const state = replay(record, { ...options, structuralOnly: true })
  if (state.usedFigures.has(input.fig)) throw new Error(`matchlog.appendMove: figure ${input.fig} already used`)

  const cells = resolvePlacement(figure, input.dots)
  if (!cells) throw new Error(`matchlog.appendMove: no placement from dots for F${input.fig}`)
  const sortedCells = sortCells(cells.map(([r, c]) => [r, c] as Cell))
  const notation = input.notation ?? rules.formatNotation(
    input.fig,
    input.dots.map(([r, c]) => ({ r, c })),
    record.board.rows,
  )
  const deadBefore = rules.computeDeadCells(state.cells, record.board.rows).size
  const check = rules.checkPlacement(cells, state.cells, record.board.rows, input.result?.fairPlay ?? false)
  if (!check.ok) throw new Error(`matchlog.appendMove: illegal placement: ${check.reason ?? 'rejected'}`)

  const after = new Set(state.cells)
  cells.forEach(([r, c]) => after.add(rules.cellKey(r, c)))
  const deadAfter = rules.computeDeadCells(after, record.board.rows).size
  const result: MatchMove['result'] = {
    ok: true,
    reason: null,
    overhangPermille: Math.round((check.overhangRatio ?? 0) * 1000),
    fairPlay: input.result?.fairPlay ?? false,
    newDead: deadAfter - deadBefore,
    sealsExit: Boolean(check.sealsExit),
  }
  if (input.result && JSON.stringify(input.result) !== JSON.stringify(result)) {
    throw new Error('matchlog.appendMove: supplied result disagrees with the engine')
  }
  const timing = { ...input.timing, responseMs: canonicalResponseMs(input.timing) }
  const move: MatchMove = {
    seq: state.lastSeq + 1,
    side: input.side,
    fig: input.fig,
    notation,
    dots: input.dots.map(([r, c]) => [r, c] as Cell),
    cells: sortedCells,
    result,
    timing,
    snapshotAfter: sortKeys([...after]),
  }
  const errors: string[] = []
  if (!validateRecord({ ...record, moves: [...record.moves, move] }, errors)) {
    throw new Error(`matchlog.appendMove: produced invalid move: ${errors.join('; ')}`)
  }
  return finalize({
    ...record,
    updatedAt: now(),
    moves: [...record.moves, move],
  })
}

export interface SerializeOptions {
  indent?: number | string
  trailingNewline?: boolean
}

export function serialize(record: MatchRecord, options: SerializeOptions = {}): string {
  const text = JSON.stringify(record, null, options.indent ?? 2)
  return options.trailingNewline === false ? text : `${text}\n`
}

export interface ParseOptions {
  verify?: boolean
}

export function parse(text: string, options: ParseOptions = {}): MatchRecord {
  assertNoDuplicateKeys(text)
  const value: unknown = JSON.parse(text)
  const errors: string[] = []
  if (!validateRecord(value, errors)) throw new Error(`matchlog.parse: invalid record: ${errors.join('; ')}`)
  const record = value as MatchRecord
  if (options.verify !== false) {
    const result = verify(record)
    if (!result.ok) throw new Error(`matchlog.parse: verification failed: ${result.errors.join('; ')}`)
  }
  return record
}

/** Create a self/opponent/segment view; original seq and snapshots are preserved. */
export interface SliceOptions {
  /** Fixed `updatedAt` for deterministic cross-language parity tests. */
  updatedAt?: string
}

export function slice(record: MatchRecord, scope: Scope, range: { from?: number; to?: number } = {}, options: SliceOptions = {}): MatchRecord {
  if (record.scope !== 'full') throw new Error('matchlog.slice: slice from a full record')
  const from = range.from ?? 1
  const to = range.to ?? Number.MAX_SAFE_INTEGER
  let scopeFilter: Record<string, number | string>
  if (scope === 'full') {
    scopeFilter = {}
  } else if (scope === 'self' || scope === 'opponent') {
    scopeFilter = { side: scope }
  } else if (scope === 'segment') {
    if (range.from === undefined || range.to === undefined) throw new Error('matchlog.slice: segment needs from and to')
    scopeFilter = { from, to }
  } else {
    throw new Error(`matchlog.slice: unknown scope ${String(scope)}`)
  }
  const moves = record.moves
    .filter((move) => {
      if (scope === 'self' || scope === 'opponent') return move.side === scope
      return move.seq >= from && move.seq <= to
    })
    .map((move) => ({
      ...move,
      dots: move.dots.map(([r, c]) => [r, c] as Cell),
      cells: move.cells.map(([r, c]) => [r, c] as Cell),
      snapshotAfter: [...move.snapshotAfter],
      result: { ...move.result },
      timing: { ...move.timing },
    }))
  const view: MatchRecord = {
    ...record,
    scope,
    scopeFilter: scope === 'full' ? undefined : (scopeFilter as MatchRecord['scopeFilter']),
    source: scope === 'full' ? undefined : { id: record.id, checksum: record.checksum, digest: record.digest },
    moves,
    updatedAt: options.updatedAt ?? now(),
    checksum: '',
    digest: '',
  }
  if (view.scopeFilter === undefined) delete view.scopeFilter
  if (view.source === undefined) delete view.source
  return finalize(view)
}

export function takeSnapshot(record: MatchRecord, seq?: number): Snapshot {
  const move = seq === undefined
    ? record.moves[record.moves.length - 1]
    : record.moves.find((candidate) => candidate.seq === seq)
  return { seq: move?.seq ?? 0, cells: move ? [...move.snapshotAfter] : [] }
}

/** Resume after a checkpoint as a `segment` record starting at the next move. */
export function applySnapshot(record: MatchRecord, snapshot: Snapshot): MatchRecord {
  if (snapshot.seq < 0 || snapshot.seq > takeSnapshot(record).seq) {
    throw new Error('matchlog.applySnapshot: snapshot seq outside the record')
  }
  const checkpoint = snapshot.seq === 0 ? [] : record.moves.find((move) => move.seq === snapshot.seq)?.snapshotAfter
  if (!checkpoint || JSON.stringify(sortKeys(checkpoint)) !== JSON.stringify(sortKeys(snapshot.cells))) {
    throw new Error('matchlog.applySnapshot: snapshot cells do not match the record')
  }
  return slice(record, 'segment', { from: snapshot.seq + 1, to: takeSnapshot(record).seq })
}

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char)

export function exportTo(record: MatchRecord, format: ExportFormat): string {
  if (format === 'json') return serialize(record)
  if (format === 'csv') {
    const rows = [
      'seq,side,fig,notation,responseMs,ok,newDead,sealsExit',
      ...record.moves.map((move) => [
        move.seq, move.side, move.fig, move.notation, move.timing.responseMs,
        move.result.ok, move.result.newDead, move.result.sealsExit,
      ].join(',')),
    ]
    return rows.join('\n')
  }
  if (format === 'markdown') {
    const lines = [
      `# PuzzleStow match ${record.id}`,
      '',
      `Scope: ${record.scope} · Board: ${record.board.rows}×${record.board.cols} · ${record.board.mode}`,
      '',
      '| Seq | Side | Figure | Notation | Response ms | OK | New dead | Seals exit |',
      '|---:|---|---:|---|---:|:---:|---:|:---:|',
      ...record.moves.map((move) =>
        `| ${move.seq} | ${move.side} | F${String(move.fig).padStart(2, '0')} | ${move.notation} | ${move.timing.responseMs} | ${move.result.ok ? '✓' : '✗'} | ${move.result.newDead} | ${move.result.sealsExit ? '✓' : '✗'} |`),
    ]
    return lines.join('\n')
  }
  if (format === 'html') {
    const rows = record.moves.map((move) =>
      `<tr><td>${move.seq}</td><td>${escapeHtml(move.side)}</td><td>F${String(move.fig).padStart(2, '0')}</td>` +
      `<td>${escapeHtml(move.notation)}</td><td>${move.timing.responseMs}</td><td>${move.result.ok ? 'OK' : 'FAIL'}</td></tr>`).join('\n')
    return `<table><thead><tr><th>Seq</th><th>Side</th><th>Figure</th><th>Notation</th><th>Response ms</th><th>Result</th></tr></thead><tbody>${rows}</tbody></table>`
  }
  return [
    '[Event "PuzzleStow"]',
    `[Set "${record.figureSet.id}"]`,
    `[Board "${record.board.rows}x${record.board.cols} ${record.board.mode}"]`,
    `[Scope "${record.scope}"]`,
    '',
    ...record.moves.map((move, index) =>
      `${index + 1}. ${move.side === 'self' ? 'W' : 'B'} ${move.notation} {fig:${move.fig} response:${move.timing.responseMs}ms}${move.result.sealsExit ? ' {seals-exit}' : ''}`),
  ].join('\n')
}

export function verify(record: MatchRecord, options: VerifyOptions = {}): VerifyResult {
  const errors: string[] = []
  if (!validateRecord(record, errors)) return { ok: false, errors }
  const expectedChecksum = sha256Label(baseOf(record))
  const expectedDigest = sha256Label(digestBaseOf(record))
  if (record.checksum !== expectedChecksum) errors.push(`checksum: expected ${expectedChecksum}`)
  if (record.digest !== expectedDigest) errors.push(`digest: expected ${expectedDigest}`)
  if (record.figureSet.hash !== figureSetHash(options.figures ?? FIGURES_V1)) {
    errors.push('figureSet.hash: does not match the bundled 27-figure set')
  }
  if (record.checksum.length !== HASH_LENGTH + 7) errors.push('checksum: malformed label')

  record.moves.forEach((move) => {
    try {
      canonicalResponseMs(move.timing)
    } catch (error) {
      errors.push(`moves[${move.seq}].timing: ${(error as Error).message}`)
    }
    const timestamps = [move.timing.requestedAt, move.timing.answeredAt, move.timing.responseRequestedAt, move.timing.responseAnsweredAt]
      .filter((stamp): stamp is string => typeof stamp === 'string')
      .map(Date.parse)
    for (let i = 1; i < timestamps.length; i++) {
      if (timestamps[i] < timestamps[i - 1]) errors.push(`moves[${move.seq}].timing: timestamps not ordered`)
    }
  })

  if (record.scope === 'full' && !options.skipReplay) {
    try {
      replay(record, options)
    } catch (error) {
      errors.push(`replay: ${(error as Error).message}`)
    }
  }
  if (record.scope !== 'full' && options.sourceRecord) {
    const source = options.sourceRecord
    if (record.source?.checksum !== source.checksum || record.source?.digest !== source.digest) {
      errors.unshift('source: checksum/digest do not match the supplied full record')
    }
  }
  return { ok: errors.length === 0, errors }
}

/** v1 is the first version; migration normalizes hashes without changing history. */
export function migrate(record: MatchRecord): MatchRecord {
  const errors: string[] = []
  if (!validateRecord(record, errors)) throw new Error(`matchlog.migrate: invalid record: ${errors.join('; ')}`)
  if (record.version !== 1) throw new Error(`matchlog.migrate: unsupported version ${record.version}`)
  return finalize(record)
}
