-- Expo push tokens for PuzzleStow accounts. Writes go through the
-- `push-token` Edge Function so the client can never register a token for
-- another user; RLS only allows a user to read/revoke their own rows.

create table if not exists public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token text not null,
  platform text not null check (platform in ('ios', 'android', 'web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, token)
);

comment on table public.push_tokens is
  'Expo push tokens registered by the native app; one row per account/device token.';
comment on column public.push_tokens.token is
  'ExpoPushToken[...] value. Never exposed to another user.';

alter table public.push_tokens enable row level security;

create policy "Users can read their own push tokens"
  on public.push_tokens for select
  using (auth.uid() = user_id);

create policy "Users can delete their own push tokens"
  on public.push_tokens for delete
  using (auth.uid() = user_id);

create index if not exists push_tokens_user_id_idx on public.push_tokens (user_id);
