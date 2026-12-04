// Task #44 — extended matchlog capabilities, checked against Python-generated golden values.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  canonicalize,
  diff,
  merge,
  metrics,
  parse,
  parseShareCode,
  parseShareLink,
  redact,
  shareCode,
  shareLink,
  sha256Label,
  slice,
  verify,
} from '../../src/lib/matchlog'

const golden = JSON.parse(readFileSync('tests/fixtures/matchlog/extended.json', 'utf8'))
const example = (name: string) => parse(readFileSync(`docs/matchlog/examples/${name}.json`, 'utf8'))
const full = example('full')

describe('matchlog extended capabilities (#44)', () => {
  it('redacts to a valid self view with a deterministic identity', () => {
    const red = redact(full, { dropOpponent: true, anonymize: true, updatedAt: golden.fixedUpdatedAt })
    expect(red.id).toBe(golden.redacted.id)
    expect(red.checksum).toBe(golden.redacted.checksum)
    expect(red.digest).toBe(golden.redacted.digest)
    expect(red.scope).toBe(golden.redacted.scope)
    expect(red.moves.map((move) => move.seq)).toEqual(golden.redacted.seqs)
    expect(verify(red, { sourceRecord: full }).ok).toBe(true)
  })

  it('round-trips uncompressed share codes and gzip share links', async () => {
    const code = shareCode(full)
    expect(code).toBe(golden.shareCode)
    expect(parseShareCode(code).checksum).toBe(full.checksum)

    const link = await shareLink(full)
    expect(link.startsWith('psg1.')).toBe(true)
    const restored = await parseShareLink(link)
    expect(sha256Label(canonicalize(restored))).toBe(golden.shareLinkCanonicalHash)
    expect(restored.checksum).toBe(full.checksum)
  })

  it('computes the same metrics as Python', () => {
    expect(metrics(full)).toEqual(golden.metrics)
  })

  it('reports the same diff as Python', () => {
    expect(diff(full, example('self'))).toEqual(golden.diffFullSelf)
  })

  it('merges overlapping full records deterministically', () => {
    const short = slice(full, 'full', { from: 1, to: 3 }, { updatedAt: golden.fixedUpdatedAt })
    const merged = merge(full, short, { updatedAt: golden.fixedUpdatedAt })
    expect(merged.checksum).toBe(golden.merge.checksum)
    expect(merged.digest).toBe(golden.merge.digest)
    expect(merged.moves.map((move) => move.seq)).toEqual(golden.merge.seqs)
    expect(verify(merged).ok).toBe(true)
    const conflicting = JSON.parse(JSON.stringify(full)) as typeof full
    conflicting.moves[0].timing.responseMs += 1
    expect(() => merge(full, conflicting, { strategy: 'error' })).toThrow()
  })
})
