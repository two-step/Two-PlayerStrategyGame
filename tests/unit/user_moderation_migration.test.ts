// Static regression guard for the UC-17 migration (TO_DO.docx 55).
// The Supabase SQL editor reported 42883 because the migration called the old
// is_admin(uuid) signature, which migration 20260911121800 deliberately dropped.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const sql = readFileSync('supabase/migrations/20261203220000_add_user_moderation.sql', 'utf8')
// Comments explain the trap by naming the obsolete call; only executable SQL matters.
const executable = sql.split('\n').filter(line => !line.trim().startsWith('--')).join('\n')

describe('UC-17 user-moderation migration', () => {
  it('uses the zero-argument is_admin() helper, not the dropped is_admin(uuid)', () => {
    expect(executable).toContain('public.is_admin()')
    expect(executable).not.toContain('public.is_admin(auth.uid())')
  })

  it('can be re-run after a partially applied attempt', () => {
    expect(executable).toContain('add column if not exists is_active')
    expect(executable).toContain('create index if not exists users_is_active_idx')
    expect(executable).toContain('drop policy if exists "Admins read all users"')
    expect(executable).toContain('drop policy if exists "Admins moderate users"')
    expect(executable).toContain('create or replace function public.guard_user_active_status()')
    expect(executable).toContain('drop trigger if exists users_guard_active_status')
  })

  it('keeps the guard on is_active and exempts the service role', () => {
    expect(executable).toContain('new.is_active is distinct from old.is_active')
    expect(executable).toContain("coalesce(auth.jwt() ->> 'role', '') <> 'service_role'")
  })
})
