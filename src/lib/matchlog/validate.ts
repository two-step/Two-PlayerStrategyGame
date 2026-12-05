import type { MatchRecord } from './types.ts'

const HASH = /^sha256:[0-9a-f]{64}$/
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}(Z|[+-]\d{2}:\d{2})$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const NOTATION = /^(0[1-9]|1[0-9]|2[0-7])(?:[A-K](?:[0-9]|1[0-4])){1,2}$/
const CELL_KEY = /^(?:[0-9]|10),(?:[0-9]|1[0-4])$/

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value)

function exactKeys(value: Record<string, unknown>, allowed: string[], required: string[], path: string, errors: string[]) {
  for (const key of required) if (!(key in value)) errors.push(`${path}.${key}: missing`)
  for (const key of Object.keys(value)) if (!allowed.includes(key)) errors.push(`${path}.${key}: unknown field`)
}

function checkCell(value: unknown, path: string, errors: string[]) {
  if (!Array.isArray(value) || value.length !== 2 || !isInt(value[0]) || !isInt(value[1])) {
    errors.push(`${path}: expected [row, col] integers`)
    return
  }
  if (value[0] < 0 || value[0] > 10) errors.push(`${path}: row out of 0..10`)
  if (value[1] < 0 || value[1] > 14) errors.push(`${path}: col out of 0..14`)
}

function checkCellList(value: unknown, path: string, errors: string[], max: number) {
  if (!Array.isArray(value) || value.length < 1 || value.length > max) {
    errors.push(`${path}: expected 1..${max} cells`)
    return
  }
  value.forEach((cell, index) => checkCell(cell, `${path}[${index}]`, errors))
}

function checkResult(value: unknown, path: string, errors: string[]) {
  if (!isObject(value)) {
    errors.push(`${path}: expected object`)
    return
  }
  exactKeys(
    value,
    ['ok', 'reason', 'overhangPermille', 'fairPlay', 'newDead', 'sealsExit'],
    ['ok', 'reason', 'overhangPermille', 'fairPlay', 'newDead', 'sealsExit'],
    path,
    errors,
  )
  if (typeof value.ok !== 'boolean') errors.push(`${path}.ok: expected boolean`)
  if (value.reason !== null && typeof value.reason !== 'string') errors.push(`${path}.reason: expected string or null`)
  if (!isInt(value.overhangPermille) || value.overhangPermille < 0 || value.overhangPermille > 1000) {
    errors.push(`${path}.overhangPermille: expected integer 0..1000`)
  }
  if (typeof value.fairPlay !== 'boolean') errors.push(`${path}.fairPlay: expected boolean`)
  if (!isInt(value.newDead) || value.newDead < 0) errors.push(`${path}.newDead: expected non-negative integer`)
  if (typeof value.sealsExit !== 'boolean') errors.push(`${path}.sealsExit: expected boolean`)
}

function checkTiming(value: unknown, path: string, errors: string[]) {
  if (!isObject(value)) {
    errors.push(`${path}: expected object`)
    return
  }
  exactKeys(
    value,
    ['requestedAt', 'answeredAt', 'responseRequestedAt', 'responseAnsweredAt', 'responseMs', 'qualification'],
    ['requestedAt', 'answeredAt', 'responseMs', 'qualification'],
    path,
    errors,
  )
  for (const key of ['requestedAt', 'answeredAt', 'responseRequestedAt', 'responseAnsweredAt'] as const) {
    if (key in value && (typeof value[key] !== 'string' || !TIMESTAMP.test(value[key] as string))) {
      errors.push(`${path}.${key}: expected ISO timestamp with milliseconds and offset`)
    }
  }
  if (!isInt(value.responseMs) || value.responseMs < 0) errors.push(`${path}.responseMs: expected non-negative integer`)
  if (typeof value.qualification !== 'boolean') errors.push(`${path}.qualification: expected boolean`)
  if (value.qualification === true) {
    for (const key of ['responseRequestedAt', 'responseAnsweredAt'] as const) {
      if (!(key in value)) errors.push(`${path}.${key}: required for qualification moves`)
    }
  }
}

function checkMove(value: unknown, path: string, errors: string[]) {
  if (!isObject(value)) {
    errors.push(`${path}: expected object`)
    return
  }
  exactKeys(
    value,
    ['seq', 'side', 'fig', 'notation', 'dots', 'cells', 'result', 'timing', 'snapshotAfter'],
    ['seq', 'side', 'fig', 'notation', 'dots', 'cells', 'result', 'timing', 'snapshotAfter'],
    path,
    errors,
  )
  if (!isInt(value.seq) || value.seq < 1) errors.push(`${path}.seq: expected positive integer`)
  if (value.side !== 'self' && value.side !== 'opponent') errors.push(`${path}.side: expected self or opponent`)
  if (!isInt(value.fig) || value.fig < 1 || value.fig > 27) errors.push(`${path}.fig: expected 1..27`)
  if (typeof value.notation !== 'string' || !NOTATION.test(value.notation)) errors.push(`${path}.notation: bad notation`)
  checkCellList(value.dots, `${path}.dots`, errors, 2)
  checkCellList(value.cells, `${path}.cells`, errors, 7)
  checkResult(value.result, `${path}.result`, errors)
  checkTiming(value.timing, `${path}.timing`, errors)
  if (!Array.isArray(value.snapshotAfter)) {
    errors.push(`${path}.snapshotAfter: expected array`)
  } else {
    value.snapshotAfter.forEach((key, index) => {
      if (typeof key !== 'string' || !CELL_KEY.test(key)) errors.push(`${path}.snapshotAfter[${index}]: bad cell key`)
    })
    if (new Set(value.snapshotAfter).size !== value.snapshotAfter.length) {
      errors.push(`${path}.snapshotAfter: duplicate cell keys`)
    }
  }
}

/** Structural validation against the v1 JSON Schema (without an external validator). */
export function validateRecord(value: unknown, errors: string[] = []): value is MatchRecord {
  if (!isObject(value)) {
    errors.push('record: expected object')
    return false
  }
  exactKeys(
    value,
    ['format', 'version', 'id', 'createdAt', 'updatedAt', 'board', 'figureSet', 'scope', 'scopeFilter', 'source', 'moves', 'checksum', 'digest'],
    ['format', 'version', 'id', 'createdAt', 'updatedAt', 'board', 'figureSet', 'scope', 'moves', 'checksum', 'digest'],
    'record',
    errors,
  )
  if (value.format !== 'puzzlestow-match') errors.push('record.format: must be puzzlestow-match')
  if (value.version !== 1) errors.push('record.version: must be 1')
  if (typeof value.id !== 'string' || !UUID.test(value.id)) errors.push('record.id: expected UUID v4')
  for (const key of ['createdAt', 'updatedAt'] as const) {
    if (typeof value[key] !== 'string' || !TIMESTAMP.test(value[key] as string)) {
      errors.push(`record.${key}: expected ISO timestamp with milliseconds and offset`)
    }
  }
  if (!isObject(value.board)) {
    errors.push('record.board: expected object')
  } else {
    exactKeys(value.board, ['rows', 'cols', 'mode', 'entry', 'bottomRow'], ['rows', 'cols', 'mode', 'entry', 'bottomRow'], 'record.board', errors)
    if (value.board.rows !== 11) errors.push('record.board.rows: must be 11')
    if (value.board.cols !== 15) errors.push('record.board.cols: must be 15')
    if (!['sandbox', 'practice', 'rated'].includes(value.board.mode as string)) errors.push('record.board.mode: invalid')
    if (value.board.entry !== 'A0') errors.push('record.board.entry: must be A0')
    if (value.board.bottomRow !== 'A') errors.push('record.board.bottomRow: must be A')
  }
  if (!isObject(value.figureSet)) {
    errors.push('record.figureSet: expected object')
  } else {
    exactKeys(value.figureSet, ['id', 'hash'], ['id', 'hash'], 'record.figureSet', errors)
    if (value.figureSet.id !== '27-fixed-v1') errors.push('record.figureSet.id: must be 27-fixed-v1')
    if (typeof value.figureSet.hash !== 'string' || !HASH.test(value.figureSet.hash)) {
      errors.push('record.figureSet.hash: bad sha256 label')
    }
  }
  if (!['full', 'self', 'opponent', 'segment'].includes(value.scope as string)) errors.push('record.scope: invalid')
  if (value.scope === 'full' && ('scopeFilter' in value || 'source' in value)) {
    errors.push('record: full scope must not have scopeFilter or source')
  }
  if (value.scope !== 'full' && !('source' in value)) errors.push('record.source: required for a scoped record')
  if ('scopeFilter' in value) {
    if (!isObject(value.scopeFilter)) {
      errors.push('record.scopeFilter: expected object')
    } else {
      exactKeys(value.scopeFilter, ['side', 'from', 'to'], [], 'record.scopeFilter', errors)
      if ('side' in value.scopeFilter && !['self', 'opponent'].includes(value.scopeFilter.side as string)) {
        errors.push('record.scopeFilter.side: invalid')
      }
      for (const key of ['from', 'to'] as const) {
        if (key in value.scopeFilter && (!isInt(value.scopeFilter[key]) || (value.scopeFilter[key] as number) < 1)) {
          errors.push(`record.scopeFilter.${key}: expected positive integer`)
        }
      }
    }
  }
  if (value.scope === 'segment') {
    const filter = value.scopeFilter as Record<string, unknown> | undefined
    if (!filter || !('from' in filter) || !('to' in filter)) errors.push('record.scopeFilter: segment needs from and to')
  }
  if ((value.scope === 'self' || value.scope === 'opponent') && value.scopeFilter) {
    const filter = value.scopeFilter as Record<string, unknown>
    if (filter.side !== value.scope) errors.push('record.scopeFilter.side: must match scope')
  }
  if ('source' in value && isObject(value.source)) {
    exactKeys(value.source, ['id', 'checksum', 'digest'], ['id', 'checksum', 'digest'], 'record.source', errors)
    for (const key of ['checksum', 'digest'] as const) {
      if (typeof value.source[key] !== 'string' || !HASH.test(value.source[key] as string)) {
        errors.push(`record.source.${key}: bad sha256 label`)
      }
    }
  }
  if (!Array.isArray(value.moves)) {
    errors.push('record.moves: expected array')
  } else {
    value.moves.forEach((move, index) => checkMove(move, `record.moves[${index}]`, errors))
  }
  for (const key of ['checksum', 'digest'] as const) {
    if (typeof value[key] !== 'string' || !HASH.test(value[key] as string)) {
      errors.push(`record.${key}: bad sha256 label`)
    }
  }
  return errors.length === 0
}

/** JSON.parse accepts duplicate keys; v1 canonicalization forbids them. */
export function assertNoDuplicateKeys(text: string): void {
  const stack: Set<string>[] = []
  let i = 0
  const skipWhitespace = () => {
    while (i < text.length && /\s/.test(text[i])) i++
  }
  while (i < text.length) {
    const char = text[i]
    if (char === '{') {
      stack.push(new Set())
      i++
    } else if (char === '}' || char === ']') {
      stack.pop()
      i++
    } else if (char === '"') {
      const start = i
      i++
      while (i < text.length) {
        if (text[i] === '\\') {
          i += 2
          continue
        }
        if (text[i] === '"') {
          i++
          break
        }
        i++
      }
      skipWhitespace()
      if (text[i] === ':') {
        const key = JSON.parse(text.slice(start, i).trim()) as string
        const keys = stack[stack.length - 1]
        if (keys) {
          if (keys.has(key)) throw new Error(`matchlog.parse: duplicate JSON key "${key}"`)
          keys.add(key)
        }
      }
    } else {
      i++
    }
  }
}
