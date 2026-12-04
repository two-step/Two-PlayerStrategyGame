/** PuzzleStow matchlog — canonical replayable match records, format v1. */
export {
  appendMove,
  applySnapshot,
  canonicalResponseMs,
  createMatch,
  exportTo,
  migrate,
  parse,
  replay,
  serialize,
  slice,
  takeSnapshot,
  verify,
} from './core'
export type { ParseOptions, SerializeOptions, SliceOptions } from './core'
export { loadJsonFromFile, loadRecordFromFile, saveJsonToFile, saveRecordToFile, suggestedFileName } from './fileio'
export type { LoadJsonOutcome, LoadOutcome, LoadStatus, SaveOutcome, SaveStatus } from './fileio'
export { canonicalize, digestHex, sha256Hex, sha256Label } from './canonical'
export { FIGURES_V1, FIGURE_SET_ID, figureById, figureSetHash } from './figures'
export { assertNoDuplicateKeys, validateRecord } from './validate'
export {
  diff,
  merge,
  metrics,
  parseShareCode,
  parseShareLink,
  redact,
  shareCode,
  shareLink,
} from './extended'
export type { DiffResult, MergeOptions, MetricsResult, RedactOptions } from './extended'
export type {
  BoardInfo,
  Cell,
  CreateMatchMeta,
  ExportFormat,
  FigureDefinition,
  FigureSetInfo,
  MatchMove,
  MatchRecord,
  MoveInput,
  MoveResult,
  MoveTiming,
  ReplayOptions,
  ReplayResult,
  Scope,
  ScopeFilter,
  Side,
  Snapshot,
  SourceInfo,
  VerifyOptions,
  VerifyResult,
} from './types'
