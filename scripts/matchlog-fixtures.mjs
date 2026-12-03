// Generates the canonical `puzzlestow-match` v1 conformance examples from the
// shared 27-figure fixture. Run with the TypeScript transform flag because the
// legal-placement check imports the engine directly:
//
//   node --experimental-transform-types scripts/matchlog-fixtures.mjs
//
// The generator is deterministic: the same fixture and engine always produce
// byte-identical JSON files, including checksums and deterministic digests.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import * as rules from '../src/engine/rules.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const fixture = JSON.parse(readFileSync(resolve(root, 'tests/fixtures/otgruzka_figures.json'), 'utf8'))
const outDir = resolve(root, 'docs/matchlog/examples')

// ── PuzzleStow Canonical JSON (PS-CJ) ──────────────────────────────────────────
// ASCII object keys, UTF-8 strings, sorted keys, no whitespace, integers only.
// This is the byte stream hashed by `checksum` and `digest`.
function canonical(value) {
  if (value === null) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error(`non-integer in canonical JSON: ${value}`)
    return String(value)
  }
  if (typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(',')}}`
  }
  throw new Error(`unsupported canonical JSON value: ${typeof value}`)
}

function sha256(value) {
  return `sha256:${createHash('sha256').update(canonical(value), 'utf8').digest('hex')}`
}

function finalize(record) {
  const base = { ...record }
  delete base.checksum
  delete base.digest
  const digestBase = { ...base }
  delete digestBase.createdAt
  delete digestBase.updatedAt
  return { ...base, checksum: sha256(base), digest: sha256(digestBase) }
}

// ── Figure-set identity ───────────────────────────────────────────────────────
// Local dot coordinates become indices into row/col-sorted cells; two-dot
// figures are left-first canon (smaller column, then smaller row).
function canonicalFigures(figures) {
  return figures
    .map((f) => {
      const indexed = f.cells.map((c, i) => ({ c, i }))
      indexed.sort((a, b) => a.c[0] - b.c[0] || a.c[1] - b.c[1])
      const remap = new Map(indexed.map((entry, idx) => [entry.i, idx]))
      const dots = f.reference_dots
        .map(([r, c]) => f.cells.findIndex((p) => p[0] === r && p[1] === c))
        .map((i) => remap.get(i))
        .sort((a, b) => indexed[a].c[1] - indexed[b].c[1] || indexed[a].c[0] - indexed[b].c[0])
      return { id: f.id, cells: indexed.map((e) => e.c), dots }
    })
    .sort((a, b) => a.id - b.id)
}

const canonFigures = canonicalFigures(fixture.figures)
const figureSetHash = sha256(canonFigures)

// ── One valid four-move match ─────────────────────────────────────────────────
const ROWS = 11
const byId = (id) => {
  const f = canonFigures.find((x) => x.id === id)
  if (!f) throw new Error(`unknown figure ${id}`)
  return { ...f, name: `F${id}`, label: `F${String(id).padStart(2, '0')}`, size: f.cells.length }
}

// [figure id, side, dot targets, requestedAt, answeredAt,
//  responseRequestedAt, responseAnsweredAt] — all times are +03:00.
const script = [
  [1, 'self', [[10, 2]], '20:00:00.000', '20:00:04.200', '20:00:04.500', '20:00:07.300'],
  [2, 'opponent', [[10, 3], [10, 4]], '20:00:07.300', '20:00:09.800', '20:00:10.100', '20:00:12.600'],
  [3, 'self', [[10, 5], [10, 7]], '20:00:12.600', '20:00:16.100', '20:00:16.400', '20:00:18.900'],
  [4, 'opponent', [[10, 9], [10, 12]], '20:00:18.900', '20:00:21.500', '20:00:21.800', '20:00:23.400'],
]

const iso = (t) => `2026-12-03T${t}+03:00`
const ms = (t) => Date.parse(iso(t))
const filled = new Set()
const moves = []

for (const [fig, side, targets, req, ans, respReq, respAns] of script) {
  const def = byId(fig)
  const pts = targets.map(([r, c]) => ({ r, c }))
  const cells = pts.length > 1
    ? rules.computePlacementFromDots(def, pts)
    : rules.computePlacementFromAnchor(def, 0, pts[0])
  if (!cells) throw new Error(`F${fig}: no placement from ${JSON.stringify(targets)}`)
  const deadBefore = rules.computeDeadCells(filled, ROWS).size
  const result = rules.checkPlacement(cells, filled, ROWS, false)
  if (!result.ok) throw new Error(`F${fig}: illegal example move: ${result.reason}`)
  cells.forEach(([r, c]) => filled.add(rules.cellKey(r, c)))
  const deadAfter = rules.computeDeadCells(filled, ROWS).size
  moves.push({
    seq: moves.length + 1,
    side,
    fig,
    notation: rules.formatNotation(fig, pts, ROWS),
    dots: pts.map((p) => [p.r, p.c]),
    cells: cells.map(([r, c]) => [r, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    result: {
      ok: true,
      reason: null,
      overhangPermille: Math.round((result.overhangRatio ?? 0) * 1000),
      fairPlay: false,
      newDead: deadAfter - deadBefore,
      sealsExit: Boolean(result.sealsExit),
    },
    timing: {
      requestedAt: iso(req),
      answeredAt: iso(ans),
      responseRequestedAt: iso(respReq),
      responseAnsweredAt: iso(respAns),
      responseMs: ms(ans) - ms(req) + (ms(respAns) - ms(respReq)),
      qualification: true,
    },
    snapshotAfter: [...filled].sort((a, b) => {
      const [ar, ac] = a.split(',').map(Number)
      const [br, bc] = b.split(',').map(Number)
      return ar - br || ac - bc
    }),
  })
}

const meta = {
  format: 'puzzlestow-match',
  version: 1,
  id: '11111111-2222-4333-8444-555555555555',
  createdAt: iso('20:00:00.000'),
  updatedAt: iso('20:00:23.400'),
  board: { rows: 11, cols: 15, mode: 'rated', entry: 'A0', bottomRow: 'A' },
  figureSet: { id: '27-fixed-v1', hash: figureSetHash },
}

const full = finalize({ ...meta, scope: 'full', moves })

function scoped(scope, filter, predicate) {
  const record = {
    ...meta,
    scope,
    scopeFilter: filter,
    source: { id: full.id, checksum: full.checksum, digest: full.digest },
    moves: full.moves.filter(predicate).map((m) => ({ ...m })),
  }
  return finalize(record)
}

const examples = {
  full,
  self: scoped('self', { side: 'self' }, (m) => m.side === 'self'),
  opponent: scoped('opponent', { side: 'opponent' }, (m) => m.side === 'opponent'),
  segment: scoped('segment', { from: 2, to: 3 }, (m) => m.seq >= 2 && m.seq <= 3),
}

mkdirSync(outDir, { recursive: true })
for (const [name, record] of Object.entries(examples)) {
  writeFileSync(resolve(outDir, `${name}.json`), `${JSON.stringify(record, null, 2)}\n`, 'utf8')
}

console.log(`figureSet ${figureSetHash}`)
for (const [name, record] of Object.entries(examples)) {
  console.log(`${name}: ${record.moves.length} moves, checksum ${record.checksum}, digest ${record.digest}`)
}
