// Task #42 — published matchlog documentation must stay present and linked.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const docsDir = 'docs/matchlog'
const read = (name: string) => readFileSync(`${docsDir}/${name}`, 'utf8')

describe('matchlog documentation (#42)', () => {
  it('publishes every required document', () => {
    for (const name of [
      'README.md',
      'MATCH_FORMAT_V1.md',
      'puzzlestow-match-v1.schema.json',
      'API_TS.md',
      'API_PYTHON.md',
      'MIGRATION.md',
      'EXTENDED.md',
    ]) {
      expect(existsSync(`${docsDir}/${name}`), name).toBe(true)
    }
  })

  it('keeps every local README link resolvable', () => {
    const readme = read('README.md')
    const links = [...readme.matchAll(/\]\(\.\/([^)#]+)(?:#[^)]*)?\)/g)].map((match) => match[1])
    expect(links.length).toBeGreaterThanOrEqual(6)
    for (const link of links) {
      expect(existsSync(resolve(dirname(`${docsDir}/README.md`), link)), link).toBe(true)
    }
  })

  it('documents the full TypeScript API', () => {
    const api = read('API_TS.md')
    for (const name of [
      'createMatch', 'appendMove', 'parse', 'serialize', 'replay', 'slice',
      'verify', 'takeSnapshot', 'applySnapshot', 'exportTo', 'migrate',
      'SliceOptions', 'canonicalize', 'figureSetHash', 'validateRecord',
      'redact', 'shareCode', 'shareLink', 'metrics', 'diff', 'merge',
      'saveRecordToFile', 'loadRecordFromFile', 'suggestedFileName',
    ]) {
      expect(api, name).toContain(name)
    }
  })

  it('documents the Python API and every CLI command', () => {
    const api = read('API_PYTHON.md')
    for (const name of [
      'loads', 'dumps', 'replay', 'verify_record', 'slice_record', 'take_snapshot',
      'apply_snapshot', 'export_to', 'migrate', 'diff', 'canonical_response_ms',
      'redact', 'share_code', 'share_link', 'metrics', 'merge',
      'validate', 'replay', 'slice', 'export', 'diff',
    ]) {
      expect(api, name).toContain(name)
    }
    expect(api).toContain('puzzlestow-matchlog')
    expect(api).toContain('unittest')
  })

  it('pins the migration rules and links them from the format spec', () => {
    const migration = read('MIGRATION.md')
    expect(migration).toContain('v1 → v2 → …')
    expect(migration).toContain('unsupported version')
    expect(migration).toContain('additionalProperties: false')
    const spec = read('MATCH_FORMAT_V1.md')
    for (const link of ['README.md', 'API_TS.md', 'API_PYTHON.md', 'MIGRATION.md']) {
      expect(spec, link).toContain(link)
    }
  })
})
