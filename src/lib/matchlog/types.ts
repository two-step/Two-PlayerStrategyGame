/** Public types of the canonical PuzzleStow matchlog library (format v1). */

export type Side = 'self' | 'opponent'
export type Scope = 'full' | 'self' | 'opponent' | 'segment'
export type Cell = [number, number]

export interface BoardInfo {
  rows: 11
  cols: 15
  mode: 'sandbox' | 'practice' | 'rated'
  entry: 'A0'
  bottomRow: 'A'
}

export interface FigureSetInfo {
  id: '27-fixed-v1'
  hash: string
}

export interface SourceInfo {
  id: string
  checksum: string
  digest: string
}

export interface ScopeFilter {
  side?: Side
  from?: number
  to?: number
}

export interface MoveResult {
  ok: boolean
  reason: string | null
  overhangPermille: number
  fairPlay: boolean
  newDead: number
  sealsExit: boolean
}

export interface MoveTiming {
  requestedAt: string
  answeredAt: string
  responseRequestedAt?: string
  responseAnsweredAt?: string
  responseMs: number
  qualification: boolean
}

export interface MatchMove {
  seq: number
  side: Side
  fig: number
  notation: string
  dots: Cell[]
  cells: Cell[]
  result: MoveResult
  timing: MoveTiming
  snapshotAfter: string[]
}

export interface MatchRecord {
  format: 'puzzlestow-match'
  version: 1
  id: string
  createdAt: string
  updatedAt: string
  board: BoardInfo
  figureSet: FigureSetInfo
  scope: Scope
  scopeFilter?: ScopeFilter
  source?: SourceInfo
  moves: MatchMove[]
  checksum: string
  digest: string
}

export interface CreateMatchMeta {
  id?: string
  createdAt?: string
  mode?: BoardInfo['mode']
  figureSet?: FigureSetInfo
  scope?: Scope
}

export type MoveInput = Pick<MatchMove, 'side' | 'fig' | 'dots' | 'timing'> &
  Partial<Pick<MatchMove, 'notation' | 'cells' | 'result'>>

export interface ReplayResult {
  cells: Set<string>
  usedFigures: Set<number>
  lastSeq: number
}

export interface ReplayOptions {
  figures?: readonly FigureDefinition[]
  /** Skip the engine legality check (structural replay only). */
  structuralOnly?: boolean
}

export interface VerifyOptions extends ReplayOptions {
  /** Do not run the full replay even for `full` records. */
  skipReplay?: boolean
  /** Full record to cross-check `source` hashes of a scoped record. */
  sourceRecord?: MatchRecord
}

export interface VerifyResult {
  ok: boolean
  errors: string[]
}

export interface Snapshot {
  seq: number
  cells: string[]
}

export type ExportFormat = 'json' | 'csv' | 'markdown' | 'html' | 'notation'

export interface FigureDefinition {
  id: number
  cells: Cell[]
  /** Indices into `cells`; dot1 is the left reference dot. */
  dots: number[]
}
