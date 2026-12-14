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
} from './core.ts'
export type { ParseOptions, SerializeOptions, SliceOptions } from './core.ts'
export { loadJsonFromFile, loadRecordFromFile, loadTextFromFile, saveJsonToFile, saveRecordToFile, suggestedFileName } from './fileio.ts'
export type { LoadJsonOutcome, LoadOutcome, LoadStatus, LoadTextOutcome, SaveOutcome, SaveStatus } from './fileio.ts'
export {
  buildReviewTimeline,
  parseReviewGameText,
  pieceFromMove,
  preparePracticeRecords,
  prepareSandboxRecord,
  reviewCanContinue,
  reviewFrameState,
  truncateRecord,
} from './review.ts'
export type { ReviewFrameState, ReviewGameFile, ReviewMove, ReviewPiece } from './review.ts'
export { canonicalize, digestHex, sha256Hex, sha256Label } from './canonical.ts'
export { FIGURES_V1, FIGURE_SET_ID, figureById, figureSetHash } from './figures.ts'
export { assertNoDuplicateKeys, validateRecord } from './validate.ts'
export {
  diff,
  merge,
  metrics,
  parseShareCode,
  parseShareLink,
  redact,
  shareCode,
  shareLink,
} from './extended.ts'
export type { DiffResult, MergeOptions, MetricsResult, RedactOptions } from './extended.ts'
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
} from './types.ts'
