-- 2026-12-05: persistent forum topics for private chats with @puzzlestow_bot.
--
-- Bot API 9.4 lets a bot create topics in a private chat. The game session is
-- deleted after a game, but the topics must stay: otherwise /start would spawn
-- three new topics every time. This table is keyed by the Telegram user id,
-- which equals the private chat id for this bot. Service role only.

create table if not exists public.tg_bot_topics (
  telegram_user_id bigint primary key,
  game_topic_id bigint not null,
  daily_topic_id bigint not null,
  review_topic_id bigint not null,
  created_at timestamptz not null default now()
);

comment on table public.tg_bot_topics is
  'Persistent topic ids for private chats with @puzzlestow_bot. Written only by the Telegram Edge Function with service_role.';

alter table public.tg_bot_topics enable row level security;
