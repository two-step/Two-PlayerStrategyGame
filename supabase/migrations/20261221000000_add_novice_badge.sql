-- TO_DO.docx 54: the «Новичок» badge earned by completing the 10-step Sandbox
-- tutorial is recorded on the player's profile. Until now it lived only in
-- browser localStorage (`ps_novice_badge:<userId>`), so it never reached the
-- account record.
--
-- Invariants after this migration:
-- - Existing accounts start with novice_badge = false; the app syncs a legacy
--   browser-local badge back into this column when the profile loads.
-- - Only the owner may update the row: the ordinary "Users can update their own
--   profile" RLS policy from 20260908101531 already covers this column; no
--   additional policy or guard trigger is needed.
-- - handle_new_user() does not list novice_badge, so the default false applies
--   to newly registered accounts.
--
-- Idempotent on purpose: safe to re-run after a partial attempt.

alter table public.users
  add column if not exists novice_badge boolean not null default false;

comment on column public.users.novice_badge is
  '«Новичок» badge: true once the player finishes the 10-step Sandbox tutorial; unlocks Practice and Rated Play. Written by the client on tutorial completion (TO_DO 54).';
