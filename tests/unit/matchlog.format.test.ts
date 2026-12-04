// Canonical matchlog v1 conformance (task #39). The four example files are the
// shared TS/Python fixture set: these tests pin their hashes, schema shape,
// timing canon and engine replay invariants without depending on the future
// matchlog library implementation.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as rules from '../../src/engine/rules'
import { byId, parsePts, ROWS } from './helpers'

type Json = Record<string, any>

const root = 'docs/matchlog'
const load = (path: string): Json => JSON.parse(readFileSync(path, 'utf8'))
const example = (name: string): Json => load(`${root}/examples/${name}.json`)

function canonical(value: unknown): string {
  if (value === null) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) throw new Error(`non-integer: ${value}`)
    return String(value)
  }
  if (typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (typeof value === 'object') {
    return `{${Object.keys(value as Json)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Json)[k])}`)
      .join(',')}}`
  }
  throw new Error(`unsupported canonical value: ${typeof value}`)
}

const hash = (value: unknown): string =>
  `sha256:${createHash('sha256').update(canonical(value), 'utf8').digest('hex')}`

function baseOf(record: Json): Json {
  const base = { ...record }
  delete base.checksum
  delete base.digest
  return base
}

function digestBaseOf(record: Json): Json {
  const base = baseOf(record)
  delete base.createdAt
  delete base.updatedAt
  return base
}

const names = ['full', 'self', 'opponent', 'segment']
const full = example('full')
const examples = Object.fromEntries(names.map((n) => [n, example(n)])) as Record<string, Json>

describe('matchlog v1 · schema and examples', () => {
  it('schema is valid JSON and pins the format constants', () => {
    const schema = load(`${root}/puzzlestow-match-v1.schema.json`)
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema')
    expect(schema.properties.format.const).toBe('puzzlestow-match')
    expect(schema.properties.version.const).toBe(1)
    expect(schema.properties.scope.enum).toEqual(['full', 'self', 'opponent', 'segment'])
    expect(schema.$defs.board.properties.rows.const).toBe(11)
    expect(schema.$defs.board.properties.cols.const).toBe(15)
    expect(schema.additionalProperties).toBe(false)
    expect(schema.$defs.move.additionalProperties).toBe(false)
    expect(schema.$defs.move.properties.cells.maxItems).toBe(7)
    expect(schema.$defs.timing.allOf[0].then.required).toEqual(['responseRequestedAt', 'responseAnsweredAt'])
  })

  it('all four examples recompute their checksum and deterministic digest', () => {
    for (const name of names) {
      const record = examples[name]
      expect(record.format, name).toBe('puzzlestow-match')
      expect(record.version, name).toBe(1)
      expect(record.checksum, name).toBe(hash(baseOf(record)))
      expect(record.digest, name).toBe(hash(digestBaseOf(record)))
      expect(record.checksum, name).toMatch(/^sha256:[0-9a-f]{64}$/)
      expect(record.digest, name).toMatch(/^sha256:[0-9a-f]{64}$/)
    }
  })

  it('figureSet hash matches the canonical projection of the 27-figure fixture', () => {
    const fixture = load('tests/fixtures/otgruzka_figures.json')
    const projected = (fixture.figures as Json[]).map((f) => {
      const indexed = (f.cells as number[][]).map((c, i) => ({ c, i }))
      indexed.sort((a, b) => a.c[0] - b.c[0] || a.c[1] - b.c[1])
      const remap = new Map(indexed.map((entry, idx) => [entry.i, idx]))
      const dots = (f.reference_dots as number[][])
        .map(([r, c]) => (f.cells as number[][]).findIndex((p) => p[0] === r && p[1] === c))
        .map((i) => remap.get(i) ?? 0)
        .sort((a, b) => indexed[a].c[1] - indexed[b].c[1] || indexed[a].c[0] - indexed[b].c[0])
      return { id: f.id, cells: indexed.map((e) => e.c), dots }
    }).sort((a, b) => a.id - b.id)
    const expected = hash(projected)
    for (const name of names) expect(examples[name].figureSet.hash, name).toBe(expected)
  })

  it('full example replays through the engine, including dead cells and snapshots', () => {
    const filled = new Set<string>()
    const figs = new Set<number>()
    for (const move of full.moves as Json[]) {
      expect(figs.has(move.fig), `figure ${move.fig} reused`).toBe(false)
      figs.add(move.fig)

      const parsed = parsePts(move.notation)
      expect(parsed.figId).toBe(move.fig)
      expect(parsed.pts).toEqual(move.dots.map(([r, c]: number[]) => ({ r, c })))

      const fig = byId(move.fig)
      const cells = move.dots.length > 1
        ? rules.computePlacementFromDots(fig, parsed.pts)
        : rules.computePlacementFromAnchor(fig, 0, parsed.pts[0])
      expect(cells).not.toBeNull()
      const sorted = cells!.map(([r, c]) => [r, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1])
      expect(sorted).toEqual(move.cells)

      const deadBefore = rules.computeDeadCells(filled, ROWS).size
      const check = rules.checkPlacement(cells!, filled, ROWS)
      expect(check.ok, `seq ${move.seq}`).toBe(true)
      cells!.forEach(([r, c]) => filled.add(rules.cellKey(r, c)))
      const deadAfter = rules.computeDeadCells(filled, ROWS).size

      expect(move.result.ok).toBe(check.ok)
      expect(move.result.overhangPermille).toBe(Math.round((check.overhangRatio ?? 0) * 1000))
      expect(move.result.fairPlay).toBe(false)
      expect(move.result.newDead).toBe(deadAfter - deadBefore)
      expect(move.result.sealsExit).toBe(Boolean(check.sealsExit))
      expect(move.snapshotAfter).toEqual([...filled].sort((a, b) => {
        const [ar, ac] = a.split(',').map(Number)
        const [br, bc] = b.split(',').map(Number)
        return ar - br || ac - bc
      }))
      expect(rules.formatNotation(move.fig, parsed.pts, ROWS)).toBe(move.notation)
    }
    expect(full.moves).toHaveLength(4)
  })

  it('qualification timing is the sum of two integer think intervals', () => {
    for (const move of full.moves as Json[]) {
      const t = move.timing
      expect(t.qualification).toBe(true)
      const t0 = Date.parse(t.requestedAt)
      const t1 = Date.parse(t.answeredAt)
      const t2 = Date.parse(t.responseRequestedAt)
      const t3 = Date.parse(t.responseAnsweredAt)
      for (const stamp of [t0, t1, t2, t3]) expect(Number.isFinite(stamp)).toBe(true)
      expect(t0).toBeLessThanOrEqual(t1)
      expect(t1).toBeLessThanOrEqual(t2)
      expect(t2).toBeLessThanOrEqual(t3)
      expect(t.responseMs).toBe(t1 - t0 + (t3 - t2))
      expect(Number.isInteger(t.responseMs)).toBe(true)
    }
    expect(full.moves[0].timing.responseMs).toBe(7000)
  })

  it('scoped records preserve original seq and snapshots and link to the full record', () => {
    const bySeq = new Map((full.moves as Json[]).map((m) => [m.seq, m]))
    const expectations: Record<string, (m: Json) => boolean> = {
      self: (m) => m.side === 'self',
      opponent: (m) => m.side === 'opponent',
      segment: (m) => m.seq >= 2 && m.seq <= 3,
    }
    for (const [name, predicate] of Object.entries(expectations)) {
      const record = examples[name]
      expect(record.scope, name).toBe(name)
      expect(record.moves.map((m: Json) => m.seq)).toEqual(
        (full.moves as Json[]).filter(predicate).map((m) => m.seq),
      )
      expect(record.source).toEqual({
        id: full.id,
        checksum: full.checksum,
        digest: full.digest,
      })
      for (const move of record.moves as Json[]) {
        const original = bySeq.get(move.seq)!
        expect(move).toEqual(original)
      }
    }
    expect(examples.full.scopeFilter).toBeUndefined()
    expect(examples.full.source).toBeUndefined()
    expect(examples.self.scopeFilter).toEqual({ side: 'self' })
    expect(examples.opponent.scopeFilter).toEqual({ side: 'opponent' })
    expect(examples.segment.scopeFilter).toEqual({ from: 2, to: 3 })
  })
})
