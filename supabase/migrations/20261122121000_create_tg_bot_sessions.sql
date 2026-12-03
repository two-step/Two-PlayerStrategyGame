-- 2026-11-22: состояние диалога Telegram-бота @puzzlestow_bot в общей БД
-- (переиспользуется веб-приложением и ботом, а позже — PairSec).
--
-- Источник: PuzzleStow_MVP_DB_Diagram v2.0 §5.2.
--
-- Запись ведёт серверный обработчик (service_role / Edge Function); политик
-- insert/update для anon/authenticated здесь намеренно нет.
--
-- Гостевой сценарий: пользователь играет в Telegram без регистрации на сайте —
-- user_id остаётся NULL, сессия живёт по telegram_user_id. При последующей
-- привязке аккаунта история объединяется по public.users.telegram_id.
create table public.tg_bot_sessions (
  telegram_user_id bigint primary key,
  chat_id bigint not null,
  user_id uuid references public.users(id) on delete set null,
  locale text not null default 'ru' check (locale in ('be', 'ru', 'en')),
  active_game_id uuid references public.games(id) on delete set null,
  fsm_state text not null default 'IDLE'
    check (fsm_state in ('IDLE', 'AWAITING_PLACEMENT', 'AWAITING_FAIR_PLAY', 'AWAITING_COUNTER_REQUEST')),
  cargo_panel_message_id bigint,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

comment on table public.tg_bot_sessions is
  'Активная сессия пользователя в @puzzlestow_bot: связка с users.id (если привязан), активная партия, локаль и message_id редактируемой панели 27 грузов.';
comment on column public.tg_bot_sessions.cargo_panel_message_id is
  'message_id единственного редактируемого сообщения с панелью 27 грузов. Замена sendChecklist, недоступного без бизнес-аккаунта Telegram.';
comment on column public.tg_bot_sessions.user_id is
  'NULL для гостевой Practice-сессии без регистрации на сайте; иначе — users.id привязанного аккаунта.';

create index idx_tg_bot_sessions_user_id on public.tg_bot_sessions(user_id);
create index idx_tg_bot_sessions_active_game on public.tg_bot_sessions(active_game_id);

alter table public.tg_bot_sessions enable row level security;

create policy "Users view own tg session"
  on public.tg_bot_sessions for select
  using (auth.uid() = user_id or public.is_admin());
