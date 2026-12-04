-- TO_DO.docx 55 (UC-17): user moderation in the Admin page — list, deactivate,
-- activate. The status lives in public.users (1:1 with auth.users), so the
-- Administrator's decision is stored server-side and survives a session change.
--
-- Why a new column instead of touching auth.users: Supabase Auth is the identity
-- store and its rows must not be mutated by client SQL (AGENTS.md canon: server-
-- authoritative validation, client never judges). `is_active` follows the same
-- name/semantics already used by news_items.is_active in this schema.
--
-- IMPORTANT (signature): migration 20260911121800 DROPPED public.is_admin(uuid)
-- and replaced it with the zero-argument public.is_admin(), which reads
-- auth.uid() internally so callers cannot probe other users. Use is_admin()
-- here, never is_admin(auth.uid()).
--
-- Invariants after this migration:
-- - Every existing account stays active (default true, existing rows backfilled).
-- - Only an Administrator (or the service role) may change is_active; the
--   ordinary "users update their own profile" RLS policy still covers the other
--   columns, but the trigger below rejects a self-serve status flip.
-- - Administrators can read and update every users row; ordinary users keep
--   access to their own row only.
--
-- Idempotent on purpose: a previous run may have stopped at a failed statement
-- (e.g. the obsolete is_admin(uuid) call) after the column was already created.

alter table public.users
  add column if not exists is_active boolean not null default true;

comment on column public.users.is_active is
  'Moderation status (UC-17): true = active, false = deactivated by an Administrator. '
  'Only Administrators may change it (guard trigger below).';

create index if not exists users_is_active_idx on public.users (is_active);

-- RLS: the own-row policies from 20260908101531 stay in force; PostgreSQL ORs
-- policies, so these two add the Administrator's view of the whole table.
drop policy if exists "Admins read all users" on public.users;
create policy "Admins read all users"
  on public.users for select
  using (public.is_admin());

drop policy if exists "Admins moderate users" on public.users;
create policy "Admins moderate users"
  on public.users for update
  using (public.is_admin())
  with check (public.is_admin());

-- Column-level guard: RLS controls WHICH row may be updated, not WHICH column.
-- Without this trigger a signed-in user could flip their own status through the
-- existing profile-update policy. Service-role operations are exempt.
create or replace function public.guard_user_active_status()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.is_active is distinct from old.is_active
     and coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and not public.is_admin() then
    raise exception 'Only administrators may change user status';
  end if;
  return new;
end;
$$;

comment on function public.guard_user_active_status() is
  'UC-17: rejects is_active changes from anyone except an Administrator or the service role.';

drop trigger if exists users_guard_active_status on public.users;
create trigger users_guard_active_status
  before update on public.users
  for each row execute function public.guard_user_active_status();
