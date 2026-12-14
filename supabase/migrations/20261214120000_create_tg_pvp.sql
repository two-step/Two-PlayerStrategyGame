-- 2026-12-14: Telegram Mini App PvP — партия на двоих + зрители только для чтения.
--
-- Переиспользует существующее игровое ядро из 20261122120000_create_puzzlestow_game_tables.sql:
--   games  — партия (mode = 'tg_pvp', status waiting → active → finished),
--   moves  — пошаговый журнал (side = тот, кто ставит; requested_by_side = тот, кто заказал),
--   fair_play_confirmations — подтверждение навеса >50 % (одна строка на ход).
-- Здесь добавляются только поля PvP-состояния и таблица наблюдателей. Клиент в
-- эти таблицы напрямую не пишет и не читает: все действия идут через Edge Function
-- `tg-pvp` с service-role ключом (RLS включён, политик для anon/authenticated нет).
--
-- Применять вручную в Supabase SQL Editor (история `supabase db push` разошлась с
-- задеплоенной схемой — см. docs/PUZZLESTOW_STATE.md §8).

-- 1. Новый режим партии.
alter table public.games drop constraint if exists games_mode_check;
alter table public.games
  add constraint games_mode_check check (mode in ('rated', 'practice', 'tg_practice', 'tg_pvp'));

-- 2. Поля PvP-состояния.
--    turn_side               — чей ход (order / place / вердикт fair play) следующий;
--    pending_side            — сторона, которая обязана разместить заказанную фигуру;
--    pending_figure_id       — заказанная фигура (списана с available этой стороны);
--    pending_fair_play_move_id — ход, ожидающий вердикта соперника (pending_fair_play);
--    last_given_figure_id    — фигура, которую только что дали текущему заказчику
--                              (защита «не сразу обратно»: её нельзя заказать снова);
--    invite_code             — код приглашения для входа второго игрока/зрителей;
--    winner_reason           — five_lines | sealed_exit | pass | cargo | draw.
alter table public.games
  add column if not exists invite_code text,
  add column if not exists turn_side text,
  add column if not exists pending_side text,
  add column if not exists pending_figure_id smallint references public.figures(id),
  add column if not exists pending_fair_play_move_id uuid references public.moves(id) on delete set null,
  add column if not exists last_given_figure_id smallint references public.figures(id),
  add column if not exists winner_reason text;

alter table public.games drop constraint if exists games_turn_side_check;
alter table public.games add constraint games_turn_side_check check (turn_side in ('A', 'B'));

alter table public.games drop constraint if exists games_pending_side_check;
alter table public.games add constraint games_pending_side_check check (pending_side in ('A', 'B'));

alter table public.games drop constraint if exists games_winner_reason_check;
alter table public.games add constraint games_winner_reason_check
  check (winner_reason in ('five_lines', 'sealed_exit', 'pass', 'cargo', 'draw'));

comment on column public.games.invite_code is
  'Код приглашения PvP-партии (Mini App): по нему входит второй игрок или зритель. Уникален среди непустых.';
comment on column public.games.turn_side is
  'PvP: сторона, чей ход следующий (заказ фигуры, размещение или вердикт fair play).';
comment on column public.games.pending_figure_id is
  'PvP: фигура, заказанная соперником и ожидающая размещения стороной pending_side.';
comment on column public.games.pending_fair_play_move_id is
  'PvP: ход со статусом pending_fair_play, ожидающий approve/decline от соперника.';
comment on column public.games.last_given_figure_id is
  'PvP: последняя выданная фигура — текущий заказчик не может сразу заказать её обратно.';

create unique index if not exists idx_games_invite_code
  on public.games (invite_code) where invite_code is not null;

-- 3. Наблюдатели PvP-партий (только чтение).
create table if not exists public.tg_pvp_spectators (
  game_id uuid not null references public.games(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (game_id, user_id)
);

comment on table public.tg_pvp_spectators is
  'Зрители PvP-партий Mini App: подключаются по коду партии, получают состояние только на чтение.';

alter table public.tg_pvp_spectators enable row level security;
-- Политик нет намеренно: доступ только через service role в Edge Function tg-pvp.
