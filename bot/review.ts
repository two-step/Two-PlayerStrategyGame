// ── Review bundle for the Telegram bot ───────────────────────────────────────
// A finished bot game already has two canonical matchlog records (self and
// opponent, see bot/game.ts). The «Разбор» button in the final card sends them
// as one `puzzlestow-match-bundle` JSON document; the site opens it in
// Practice → «Загрузить партию для разбора…». Pure helpers, no network.

import type { MatchRecord } from '../src/lib/matchlog/types.ts'

export interface ReviewBundle {
  format: 'puzzlestow-match-bundle'
  version: 1
  supported: true
  boardRows: 11
  self: MatchRecord
  opponent: MatchRecord
}

export interface ReviewMatches {
  self: MatchRecord | null
  opponent: MatchRecord | null
}

/**
 * Bundle for a finished game. Null when the session has no canonical records
 * (synthetic/dev figures) or the game has no recorded moves at all.
 */
export function buildReviewBundle(matches: ReviewMatches): ReviewBundle | null {
  const { self, opponent } = matches
  if (!self || !opponent) return null
  if (self.moves.length === 0 && opponent.moves.length === 0) return null
  return {
    format: 'puzzlestow-match-bundle',
    version: 1,
    supported: true,
    boardRows: 11,
    self,
    opponent,
  }
}

/** Pretty JSON — same shape the site saves from Dev/Test and Practice. */
export function reviewDocumentText(bundle: ReviewBundle): string {
  return JSON.stringify(bundle, null, 2)
}

/** Calendar date of the game (YYYY-MM-DD) from the canonical record. */
export function reviewDate(bundle: ReviewBundle): string {
  const iso = bundle.self.createdAt || bundle.opponent.createdAt
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'unknown'
  return date.toISOString().slice(0, 10)
}

export function reviewFileName(bundle: ReviewBundle): string {
  return `puzzlestow-bot-${reviewDate(bundle)}.json`
}
