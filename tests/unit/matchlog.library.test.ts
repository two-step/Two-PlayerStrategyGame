// Task #40 — TypeScript matchlog library. Round-trip, replay, slicing, exports,
// hashes and migration are checked against the four canonical v1 examples.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { computePlacementFromAnchor, formatNotation } from '../../src/engine/rules'
import {
  appendMove,
  applySnapshot,
  assertNoDuplicateKeys,
  canonicalResponseMs,
  createMatch,
  exportTo,
  FIGURES_V1,
  migrate,
  parse,
  replay,
  serialize,
  slice,
  takeSnapshot,
  validateRecord,
  verify,
} from '../../src/lib/matchlog'
import type { MatchRecord, MoveInput } from '../../src/lib/matchlog'

const loadText = (name: string): string =>
  readFileSync(`docs/matchlog/examples/${name}.json`, 'utf8')
const load = (name: string): MatchRecord => parse(loadText(name))

const full = load('full')
const FIGURE_SET_HASH = 'sha256:e2ef9c7a5cfb4935d989acf0226ef1f7c3bf33b5119f647b6cdee74765d2a8dc'

describe('matchlog library · create, parse, verify', () => {
  it('creates an empty full record with canonical hashes', () => {
    const record = createMatch({ mode: 'sandbox', id: '22222222-2222-4222-8222-222222222222' })
    expect(record.format).toBe('puzzlestow-match')
    expect(record.version).toBe(1)
    expect(record.scope).toBe('full')
    expect(record.moves).toEqual([])
    expect(record.figureSet.hash).toBe(FIGURE_SET_HASH)
    expect(verify(record).ok).toBe(true)
  })

  it('round-trips all four canonical examples byte-for-byte through parse/serialize', () => {
    for (const name of ['full', 'self', 'opponent', 'segment']) {
      const record = load(name)
      expect(verify(record), name).toEqual({ ok: true, errors: [] })
      const restored = parse(serialize(record))
      expect(restored, name).toEqual(record)
      expect(migrate(record), name).toEqual(record)
    }
  })

  it('detects tampering and rejects malformed input', () => {
    const tampered: MatchRecord = {
      ...full,
      moves: full.moves.map((move, index) => index === 0 ? { ...move, notation: '01A3' } : move),
    }
    const result = verify(tampered)
    expect(result.ok).toBe(false)
    expect(result.errors.some((error) => error.startsWith('checksum:'))).toBe(true)
    expect(result.errors.some((error) => error.startsWith('replay:'))).toBe(true)

    expect(() => parse('{"format":"puzzlestow-match","format":"x"}')).toThrow(/duplicate JSON key/)
    expect(() => assertNoDuplicateKeys('{"a":{"b":1,"b":2}}')).toThrow(/duplicate JSON key/)
    const errors: string[] = []
    expect(validateRecord({ ...full, surprise: true }, errors)).toBe(false)
    expect(errors.some((error) => error.includes('unknown field'))).toBe(true)
  })

  it('enforces the canonical response-time sum', () => {
    const timing = { ...full.moves[0].timing, responseMs: 9999 }
    expect(() => canonicalResponseMs(timing)).toThrow(/two think intervals/)
    expect(canonicalResponseMs(full.moves[0].timing)).toBe(7000)
  })
})

describe('matchlog library · replay, append and scopes', () => {
  it('replays the full example through the engine and rebuilds its snapshots', () => {
    const state = replay(full)
    expect(state.lastSeq).toBe(4)
    expect(state.usedFigures).toEqual(new Set([1, 2, 3, 4]))
    expect(new Set(state.cells)).toEqual(new Set(takeSnapshot(full).cells))
  })

  it('appends the four example moves to a fresh record and matches the reference moves', () => {
    let record = createMatch({ mode: 'rated', id: full.id, createdAt: full.createdAt })
    for (const move of full.moves) {
      const input: MoveInput = {
        side: move.side,
        fig: move.fig,
        dots: move.dots,
        timing: move.timing,
      }
      record = appendMove(record, input)
    }
    expect(record.moves).toEqual(full.moves)
    expect(verify(record).ok).toBe(true)
    expect(() => appendMove(record, {
      side: 'self', fig: 2, dots: [[10, 13]], timing: full.moves[0].timing,
    })).toThrow(/already used/)
  })

  it('accepts a seven-cell figure from the canonical set', () => {
    const source = FIGURES_V1.find((figure) => figure.id === 25)!
    const fig = { ...source, name: 'F25', label: 'F25', size: source.cells.length }
    const cells = computePlacementFromAnchor(fig, 0, { r: 8, c: 0 })!
    const dots = fig.dots.map((index) => cells[index]) as [number, number][]
    const notation = formatNotation(25, dots.map(([r, c]) => ({ r, c })), 11)
    const record = appendMove(createMatch({ mode: 'practice' }), {
      side: 'self',
      fig: 25,
      dots,
      notation,
      timing: {
        requestedAt: '2026-12-05T00:00:00.000Z',
        answeredAt: '2026-12-05T00:00:01.000Z',
        responseMs: 1000,
        qualification: false,
      },
    })
    expect(record.moves[0].cells).toHaveLength(7)
    expect(verify(record).ok).toBe(true)
  })

  it('slices self, opponent and segment views with source links intact', () => {
    const self = slice(full, 'self')
    const opponent = slice(full, 'opponent')
    const segment = slice(full, 'segment', { from: 2, to: 3 })
    expect(self.moves.map((move) => move.seq)).toEqual([1, 3])
    expect(opponent.moves.map((move) => move.seq)).toEqual([2, 4])
    expect(segment.moves.map((move) => move.seq)).toEqual([2, 3])
    for (const view of [self, opponent, segment]) {
      expect(view.source).toEqual({ id: full.id, checksum: full.checksum, digest: full.digest })
      expect(verify(view, { sourceRecord: full }).ok).toBe(true)
      expect(() => replay(view)).toThrow(/full replay requires scope: full/)
      expect(parse(serialize(view))).toEqual(view)
    }
  })

  it('takes and applies a checkpoint snapshot', () => {
    const snapshot = takeSnapshot(full, 2)
    expect(snapshot.cells).toEqual(full.moves[1].snapshotAfter)
    const resumed = applySnapshot(full, snapshot)
    expect(resumed.scope).toBe('segment')
    expect(resumed.moves.map((move) => move.seq)).toEqual([3, 4])
    expect(verify(resumed, { sourceRecord: full }).ok).toBe(true)
    expect(() => applySnapshot(full, { seq: 2, cells: ['10,2'] })).toThrow(/do not match/)
  })
})

describe('matchlog library · exports', () => {
  it('renders all five supported export formats', () => {
    expect(exportTo(full, 'json')).toContain('"format": "puzzlestow-match"')
    const csv = exportTo(full, 'csv')
    expect(csv.split('\n')).toHaveLength(5)
    expect(csv).toContain('1,self,1,01A2,7000,true,0,false')
    const markdown = exportTo(full, 'markdown')
    expect(markdown).toContain('| Seq | Side | Figure | Notation |')
    expect(markdown).toContain('01A2')
    const html = exportTo(full, 'html')
    expect(html).toContain('<table>')
    expect(html).toContain('01A2')
    const notation = exportTo(full, 'notation')
    expect(notation).toContain('[Event "PuzzleStow"]')
    expect(notation).toContain('1. W 01A2')
    expect(notation).toContain('2. B 02A3A4')
  })
})
