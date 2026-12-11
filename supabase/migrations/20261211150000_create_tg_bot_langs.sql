-- 2026-12-11: явный выбор языка /lang для @puzzlestow_bot.
--
-- Сессия удаляется после партии, поэтому язык нельзя хранить только в ней.
-- Telegram language_code — начальное значение; button /lang фиксирует выбор
-- здесь и перекрывает автоопределение. Service role only (как tg_bot_topics).

create table if not exists public.tg_bot_langs (
  telegram_user_id bigint primary key,
  lang text not null check (lang in ('be', 'ru', 'en')),
  updated_at timestamptz not null default now()
);

comment on table public.tg_bot_langs is
  'Explicit /lang choice for Telegram bot users. Written only by the Telegram Edge Function with service_role.';

alter table public.tg_bot_langs enable row level security;
