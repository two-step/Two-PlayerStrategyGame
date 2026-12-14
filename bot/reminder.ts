// ── UC-PR-09: one gentle return message after a 48-hour pause ──────────────
//
// The bot already stores the moment a question was asked in
// `BotSession.awaitingSince`, and clears it on the next accepted move. This
// module only reads that timestamp: it never mutates the game or restarts it.
//
// One reminder per awaiting streak: a session qualifies while its age is in
// [48 h, 72 h). After 72 h a silent user is left alone instead of being
// nudged every day; a new move resets the timer naturally. No extra DB column
// and no opt-out state are needed for this v1 behaviour.
//
// Pure functions only — the sender script owns all network and Supabase I/O.

import type { BotSession } from './game.ts'
import { t, type Lang } from './i18n.ts'

export const REMINDER_AFTER_MS = 48 * 60 * 60 * 1000
export const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000

const LOCALE: Record<Lang, string> = { ru: 'ru-RU', be: 'be-BY', en: 'en-US' }

export interface ReturnReminder {
  chatId: number
  lang: Lang
  since: string
  text: string
}

function reminderDate(lang: Lang, sinceMs: number): string {
  return new Intl.DateTimeFormat(LOCALE[lang] ?? LOCALE.en, { day: 'numeric', month: 'long' }).format(sinceMs)
}

/** Pending figure the user never placed, if the current question is about one. */
function stuckFigure(session: BotSession): string | null {
  if (session.phase === 'you_place' || session.phase === 'you_fairplay') {
    return session.pendingForYou?.label ?? null
  }
  return null
}

export function reminderText(lang: Lang, since: string, figure: string | null): string {
  const sinceMs = Date.parse(since)
  const date = Number.isFinite(sinceMs)
    ? reminderDate(lang, sinceMs)
    : since
  return figure
    ? t(lang, 'returnReminderFig', { date, fig: figure })
    : t(lang, 'returnReminder', { date })
}

export function isReminderCandidate(session: BotSession, nowMs = Date.now()): boolean {
  if (session.phase === 'over') return false
  if (!session.awaitingSince) return false
  const sinceMs = Date.parse(session.awaitingSince)
  if (!Number.isFinite(sinceMs)) return false
  const age = nowMs - sinceMs
  return age >= REMINDER_AFTER_MS && age < REMINDER_AFTER_MS + REMINDER_WINDOW_MS
}

/** Deterministic selection, sorted by how long the move has been waiting. */
export function selectReturnReminders(sessions: readonly BotSession[], nowMs = Date.now()): ReturnReminder[] {
  return sessions
    .filter((session) => isReminderCandidate(session, nowMs))
    .map((session) => ({
      chatId: session.chatId,
      lang: session.lang,
      since: session.awaitingSince as string,
      text: reminderText(session.lang, session.awaitingSince as string, stuckFigure(session)),
    }))
    .sort((a, b) => Date.parse(a.since) - Date.parse(b.since))
}
