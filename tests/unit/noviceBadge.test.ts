// Novice badge persistence (TO_DO 54): localStorage remains the same-browser
// fallback, while completing the tutorial writes novice_badge = true to the
// player's public.users row. Also guards the migration against regressions.
// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { awardNoviceBadge, hasNoviceBadge } from '../../src/lib/noviceBadge'

type UpdateCall = {
  table: string
  patch: Record<string, unknown>
  column?: string
  value?: unknown
}

const updates: UpdateCall[] = []
let updateError: { message: string } | null = null

vi.mock('../../src/lib/supabaseClient', () => ({
  supabase: {
    from: (table: string) => {
      const call: UpdateCall = { table, patch: {} }
      const chain: Record<string, unknown> = {}
      chain.update = (patch: Record<string, unknown>) => {
        call.patch = patch
        updates.push(call)
        return chain
      }
      chain.eq = (column: string, value: unknown) => {
        call.column = column
        call.value = value
        return chain
      }
      chain.then = (onFulfilled: (r: { data: null; error: { message: string } | null }) => unknown) =>
        Promise.resolve({ data: null, error: updateError }).then(onFulfilled)
      return chain
    },
  },
}))

beforeEach(() => {
  window.localStorage.clear()
  updates.length = 0
  updateError = null
})

describe('novice badge helpers', () => {
  it('reads the per-account browser fallback', () => {
    expect(hasNoviceBadge('u1')).toBe(false)
    window.localStorage.setItem('ps_novice_badge:u1', '1')
    expect(hasNoviceBadge('u1')).toBe(true)
    expect(hasNoviceBadge('u2')).toBe(false)
  })

  it('awards the badge: saves the profile column and keeps the local fallback', async () => {
    await expect(awardNoviceBadge('u1')).resolves.toBe(true)
    expect(window.localStorage.getItem('ps_novice_badge:u1')).toBe('1')
    expect(hasNoviceBadge('u1')).toBe(true)
    expect(updates).toEqual([
      { table: 'users', patch: { novice_badge: true }, column: 'id', value: 'u1' },
    ])
  })

  it('a failed profile write still returns false and keeps the local fallback', async () => {
    updateError = { message: 'new row violates row-level security policy' }
    await expect(awardNoviceBadge('u1')).resolves.toBe(false)
    expect(hasNoviceBadge('u1')).toBe(true)
  })

  it('logged out, only the unowned fallback is stored and no profile write is made', async () => {
    await expect(awardNoviceBadge(null)).resolves.toBe(false)
    expect(hasNoviceBadge(null)).toBe(true)
    expect(updates).toEqual([])
  })
})

describe('novice badge migration', () => {
  const sql = readFileSync('supabase/migrations/20261221000000_add_novice_badge.sql', 'utf8')
  const executable = sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n')

  it('adds the idempotent boolean column defaulting to false', () => {
    expect(executable).toContain('add column if not exists novice_badge boolean not null default false')
  })

  it('documents the column in the schema', () => {
    expect(executable).toContain('comment on column public.users.novice_badge')
  })
})
