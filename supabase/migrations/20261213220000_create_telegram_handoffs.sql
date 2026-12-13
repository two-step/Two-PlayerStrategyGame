-- One-time, short-lived handoff for Telegram widget payloads.
-- The mobile app cannot rely on Chrome opening `mobile://` / `exp://` links,
-- so the web bridge stores the signed payload here under a random code and the
-- app picks it up after the browser tab closes. RLS is on with no policies:
-- only the service role (Edge Function) may read or write.

create table if not exists public.telegram_handoffs (
  code text primary key,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists telegram_handoffs_created_at_idx
  on public.telegram_handoffs (created_at);

alter table public.telegram_handoffs enable row level security;
