-- 2026-12-04: persistent state for @puzzlestow_bot (webhook deployment).
--
-- The original tg_bot_sessions row only held an FSM label and the cargo-panel
-- message id. A real Telegram session also needs both boards, remaining cargo,
-- pending figures and a pending fair-play verdict. The Edge Function owns the
-- whole session as one JSONB document; RLS stays service_role-only.
--
-- tg_bot_updates gives webhook delivery idempotency: Telegram may retry the
-- same update_id, and a retried move must never be applied twice.

alter table public.tg_bot_sessions
  add column if not exists state jsonb not null default '{}'::jsonb;

comment on column public.tg_bot_sessions.state is
  'Serialized BotSession: boards, available figures, phase, pending cargo and fair-play verdict. Written only by the Telegram Edge Function with service_role.';

create table if not exists public.tg_bot_updates (
  update_id bigint primary key,
  bot_username text not null default 'puzzlestow_bot',
  processed_at timestamptz not null default now()
);

comment on table public.tg_bot_updates is
  'Processed Telegram update ids. Insert-first dedupe for the webhook Edge Function; no anon/authenticated policies by design.';

alter table public.tg_bot_updates enable row level security;
