import { describe, expect, it } from 'vitest'
import { createSession } from '../../bot/game.ts'
import { loadFigures } from '../../bot/figures.ts'
import {
  REMINDER_AFTER_MS,
  REMINDER_WINDOW_MS,
  isReminderCandidate,
  reminderText,
  selectReturnReminders,
} from '../../bot/reminder.ts'

const NOW = Date.parse('2026-12-14T12:00:00.000Z')
const figures = loadFigures()
const figure12 = figures.find((f) => f.id === 12)!

function waiting(chatId: number, ageMs: number, phase: 'you_order' | 'you_place' | 'over' = 'you_place') {
  const session = createSession(chatId, 'ru', figures, 'easy', true)
  session.phase = phase
  session.awaitingSince = new Date(NOW - ageMs).toISOString()
  if (phase === 'you_place') session.pendingForYou = figure12
  return session
}

describe('UC-PR-09 return reminder', () => {
  it('starts at 48 h and stops after the 24 h reminder window', () => {
    expect(isReminderCandidate(waiting(1, REMINDER_AFTER_MS - 1), NOW)).toBe(false)
    expect(isReminderCandidate(waiting(2, REMINDER_AFTER_MS), NOW)).toBe(true)
    expect(isReminderCandidate(waiting(3, REMINDER_AFTER_MS + REMINDER_WINDOW_MS - 1), NOW)).toBe(true)
    expect(isReminderCandidate(waiting(4, REMINDER_AFTER_MS + REMINDER_WINDOW_MS), NOW)).toBe(false)
  })

  it('ignores finished games, a missing timestamp and corrupt dates', () => {
    expect(isReminderCandidate(waiting(1, REMINDER_AFTER_MS, 'over'), NOW)).toBe(false)
    const noTimer = createSession(2, 'ru', figures, 'easy', true)
    expect(isReminderCandidate(noTimer, NOW)).toBe(false)
    const corrupt = waiting(3, REMINDER_AFTER_MS)
    corrupt.awaitingSince = 'not-a-date'
    expect(isReminderCandidate(corrupt, NOW)).toBe(false)
  })

  it('names the figure the user never placed and keeps the tone gentle', () => {
    const ru = reminderText('ru', new Date(NOW - REMINDER_AFTER_MS).toISOString(), 'F12')
    const be = reminderText('be', new Date(NOW - REMINDER_AFTER_MS).toISOString(), 'F12')
    const en = reminderText('en', new Date(NOW - REMINDER_AFTER_MS).toISOString(), 'F12')
    expect(ru).toContain('Фигура F12 так и не встала')
    expect(be).toContain('Фігура F12 так і не ўстала')
    expect(en).toContain('Figure F12 is still unpacked')
    expect(reminderText('ru', new Date(NOW - REMINDER_AFTER_MS).toISOString(), null)).not.toContain('F12')
  })

  it('selects each stale game once, oldest first, with the right language', () => {
    const older = waiting(11, REMINDER_AFTER_MS + 3600_000)
    const newer = waiting(12, REMINDER_AFTER_MS)
    newer.lang = 'en'
    newer.phase = 'you_order'
    newer.pendingForYou = null
    const active = waiting(13, REMINDER_AFTER_MS - 1000)
    const picks = selectReturnReminders([newer, active, older], NOW)
    expect(picks.map((p) => p.chatId)).toEqual([11, 12])
    expect(picks[0].text).toContain('F12')
    expect(picks[1].text).toContain('waiting since')
    expect(picks[1].text).not.toContain('F12')
  })
})
