/** Extended matchlog capabilities (#44): redaction, share links, metrics, diff/merge. */
import { canonicalize, sha256Label } from './canonical.ts'
import { parse } from './core.ts'
import type { MatchRecord, MatchMove } from './types.ts'

export interface RedactOptions {
  /** Remove opponent moves and publish a `self` view. Default: true. */
  dropOpponent?: boolean
  /** Replace the UUID with a deterministic v4 UUID derived from the digest. Default: true. */
  anonymize?: boolean
  /** Fixed `updatedAt` for deterministic tests; otherwise the source value is kept. */
  updatedAt?: string
}

export interface MetricsResult {
  moves: number
  bySide: { self: number; opponent: number }
  totalResponseMs: number
  avgResponseMs: number
  maxResponseMs: number
  fairPlayEvents: number
  totalNewDead: number
  maxOverhangPermille: number
  sealedExitMoves: number
  usedFigures: number[]
  digest: string
}

export interface DiffResult {
  same: boolean
  checksumLeft: string
  checksumRight: string
  addedSeq: number[]
  removedSeq: number[]
  changedSeq: number[]
}

export interface MergeOptions {
  strategy?: 'error' | 'left' | 'right'
  updatedAt?: string
}

function finalizeRecord(record: MatchRecord): MatchRecord {
  const base: Record<string, unknown> = { ...record }
  delete base.checksum
  delete base.digest
  const digestBase: Record<string, unknown> = { ...base }
  delete digestBase.createdAt
  delete digestBase.updatedAt
  return {
    ...record,
    checksum: sha256Label(base),
    digest: sha256Label(digestBase),
  }
}

function anonymousUuid(digest: string): string {
  const hex = digest.replace(/^sha256:/, '')
  const variant = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

/** Remove opponent moves and/or the original identity, keeping the record valid v1. */
export function redact(record: MatchRecord, options: RedactOptions = {}): MatchRecord {
  if (record.scope !== 'full') throw new Error('matchlog.redact: redact from a full record')
  const dropOpponent = options.dropOpponent ?? true
  const anonymize = options.anonymize ?? true
  const id = anonymize ? anonymousUuid(record.digest) : record.id
  const moves = (dropOpponent ? record.moves.filter((move) => move.side === 'self') : record.moves)
    .map((move) => JSON.parse(JSON.stringify(move)) as MatchMove)
  const view: MatchRecord = {
    format: 'puzzlestow-match',
    version: 1,
    id,
    createdAt: record.createdAt,
    updatedAt: options.updatedAt ?? record.updatedAt,
    board: record.board,
    figureSet: record.figureSet,
    scope: dropOpponent ? 'self' : record.scope,
    moves,
    checksum: '',
    digest: '',
  }
  if (dropOpponent) {
    view.scopeFilter = { side: 'self' }
    view.source = { id, checksum: record.checksum, digest: record.digest }
  } else if (record.source) {
    view.source = { ...record.source, id: anonymize ? anonymousUuid(record.source.id) : record.source.id }
  }
  if (record.scopeFilter && !dropOpponent) view.scopeFilter = { ...record.scopeFilter }
  return finalizeRecord(view)
}

/** Deterministic, dependency-free base64url share code (PS-CJ bytes, prefix `psm1.`). */
export function shareCode(record: MatchRecord): string {
  const bytes = new TextEncoder().encode(canonicalize(record))
  return `psm1.${bytesToBase64Url(bytes)}`
}

/** Parse a `psm1.` code back into a fully verified record. */
export function parseShareCode(code: string): MatchRecord {
  if (!code.startsWith('psm1.')) throw new Error('matchlog.parseShareCode: expected psm1. prefix')
  const bytes = base64UrlToBytes(code.slice(5))
  return parse(new TextDecoder().decode(bytes))
}

/** Gzip-compressed, base64url share link; async because it uses CompressionStream. */
export async function shareLink(record: MatchRecord): Promise<string> {
  const source = new Blob([canonicalize(record)])
  const stream = source.stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  return `psg1.${bytesToBase64Url(bytes)}`
}

/** Parse a `psg1.` share link back into a fully verified record. */
export async function parseShareLink(link: string): Promise<MatchRecord> {
  if (!link.startsWith('psg1.')) throw new Error('matchlog.parseShareLink: expected psg1. prefix')
  const bytes = base64UrlToBytes(link.slice(5))
  const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))
  return parse(await new Response(stream).text())
}

/** Aggregate response-time, fair-play and dead-cell metrics for review. */
export function metrics(record: MatchRecord): MetricsResult {
  const bySide = { self: 0, opponent: 0 }
  const used = new Set<number>()
  let totalResponseMs = 0
  let maxResponseMs = 0
  let fairPlayEvents = 0
  let totalNewDead = 0
  let maxOverhangPermille = 0
  let sealedExitMoves = 0
  for (const move of record.moves) {
    bySide[move.side === 'self' ? 'self' : 'opponent'] += 1
    used.add(move.fig)
    totalResponseMs += move.timing.responseMs
    maxResponseMs = Math.max(maxResponseMs, move.timing.responseMs)
    if (move.result.fairPlay) fairPlayEvents += 1
    totalNewDead += move.result.newDead
    maxOverhangPermille = Math.max(maxOverhangPermille, move.result.overhangPermille)
    if (move.result.sealsExit) sealedExitMoves += 1
  }
  return {
    moves: record.moves.length,
    bySide,
    totalResponseMs,
    avgResponseMs: record.moves.length ? Math.floor(totalResponseMs / record.moves.length) : 0,
    maxResponseMs,
    fairPlayEvents,
    totalNewDead,
    maxOverhangPermille,
    sealedExitMoves,
    usedFigures: [...used].sort((a, b) => a - b),
    digest: record.digest,
  }
}

/** Compare two records by checksum and by seq-level changes. */
export function diff(left: MatchRecord, right: MatchRecord): DiffResult {
  const bySeq = (record: MatchRecord) => new Map(record.moves.map((move) => [move.seq, move]))
  const a = bySeq(left)
  const b = bySeq(right)
  const aSeq = [...a.keys()].sort((x, y) => x - y)
  const bSeq = [...b.keys()].sort((x, y) => x - y)
  return {
    same: left.checksum === right.checksum,
    checksumLeft: left.checksum,
    checksumRight: right.checksum,
    addedSeq: bSeq.filter((seq) => !a.has(seq)),
    removedSeq: aSeq.filter((seq) => !b.has(seq)),
    changedSeq: aSeq.filter((seq) => b.has(seq) && canonicalize(a.get(seq)) !== canonicalize(b.get(seq))),
  }
}

/** Merge moves from two full records; equal seq with different content is a conflict. */
export function merge(left: MatchRecord, right: MatchRecord, options: MergeOptions = {}): MatchRecord {
  if (left.scope !== 'full' || right.scope !== 'full') throw new Error('matchlog.merge: merge two full records')
  const strategy = options.strategy ?? 'error'
  const bySeq = new Map<number, MatchMove>()
  for (const move of left.moves) bySeq.set(move.seq, JSON.parse(JSON.stringify(move)) as MatchMove)
  for (const move of right.moves) {
    const existing = bySeq.get(move.seq)
    if (!existing) {
      bySeq.set(move.seq, JSON.parse(JSON.stringify(move)) as MatchMove)
      continue
    }
    if (canonicalize(existing) === canonicalize(move)) continue
    if (strategy === 'error') throw new Error(`matchlog.merge: conflicting move at seq ${move.seq}`)
    if (strategy === 'right') bySeq.set(move.seq, JSON.parse(JSON.stringify(move)) as MatchMove)
  }
  const moves = [...bySeq.values()].sort((a, b) => a.seq - b.seq)
  const result: MatchRecord = {
    ...left,
    updatedAt: options.updatedAt ?? left.updatedAt,
    moves,
    checksum: '',
    digest: '',
  }
  return finalizeRecord(result)
}
