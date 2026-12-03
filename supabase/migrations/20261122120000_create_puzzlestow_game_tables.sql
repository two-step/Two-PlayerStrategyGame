-- 2026-11-22: игровое ядро PuzzleStow — справочник 27 фигур, партии (гибрид
-- moves + state_snapshot), пошаговый журнал ходов и двусторонние подтверждения
-- fair play.
--
-- Источник: PuzzleStow_MVP_DB_Schema_v2.docx §5.1 (Siarhei Valchok, 2026-11-22),
-- сверено с otgruzka_figures.json (artifacts) — cells_count и bbox_max_*
-- совпадают для всех 27 фигур.
--
-- Архитектурное решение (§2 документа): пошаговое хранение moves остаётся
-- первичным источником истины (реплей UC-16, привязка fair play UC-13,
-- защита от гонок через unique (game_id, sequence_no), SQL-аналитика), а
-- games.state_snapshot — производный JSONB-снимок доски для быстрого чтения
-- ботом и вебом. Заменять одно другим нельзя.

-- 1. Справочник 27 фигур (зеркало otgruzka_figures.json для целостности FK).
--    Геометрия фигур живёт в JSON, не здесь: таблица нужна только чтобы
--    moves.figure_id был ссылочно целым.
create table public.figures (
  id smallint primary key check (id between 1 and 27),
  cells_count smallint not null check (cells_count between 1 and 7),
  bbox_max_row smallint not null check (bbox_max_row >= 0),
  bbox_max_col smallint not null check (bbox_max_col >= 0),
  reference_dots_count smallint not null check (reference_dots_count in (1, 2))
);

comment on table public.figures is
  'Справочник 27 канонических фигур из otgruzka_figures.json для целостности внешних ключей.';
comment on column public.figures.bbox_max_row is
  'Максимальный локальный индекс строки внутри bbox фигуры (0-based, от угла фигуры). Не абсолютная координата контейнера.';
comment on column public.figures.reference_dots_count is
  'Канон нотации: 1 точка (фигура 1 и 16) или 2 точки — для валидации формата записи хода.';

insert into public.figures (id, cells_count, bbox_max_row, bbox_max_col, reference_dots_count) values
  (1,1,0,0,1),  (2,2,0,1,2),  (3,3,0,2,2),  (4,4,0,3,2),  (5,5,0,4,2),
  (6,3,1,1,2),  (7,4,1,1,2),  (8,4,2,1,2),  (9,4,2,1,2),  (10,5,2,2,2),
  (11,5,2,2,2), (12,4,1,2,2), (13,4,1,2,2), (14,4,1,2,2), (15,5,1,2,2),
  (16,5,2,2,1), (17,5,2,2,2), (18,6,2,2,2), (19,6,2,2,2), (20,5,2,2,2),
  (21,5,2,2,2), (22,5,2,2,2), (23,6,2,2,2), (24,5,2,2,2), (25,7,2,2,2),
  (26,6,1,3,2), (27,6,1,3,2);

alter table public.figures enable row level security;

create policy "Anyone reads figures"
  on public.figures for select
  using (true);

-- 2. Партии.
--    container_rows: 11 = UnderLodar (rated) и Sandbox, 10 = старшие ранги.
--    player_b_id = null -> матч против детерминированного движка или бота.
create table public.games (
  id uuid primary key default gen_random_uuid(),
  mode text not null check (mode in ('rated', 'practice', 'tg_practice')),
  container_rows smallint not null default 11 check (container_rows in (10, 11)),
  status text not null default 'active'
    check (status in ('waiting', 'active', 'finished', 'abandoned')),
  player_a_id uuid references public.users(id) on delete set null,
  player_b_id uuid references public.users(id) on delete set null,
  winner_side text check (winner_side in ('A', 'B', 'draw')),
  score_a smallint not null default 0 check (score_a >= 0),
  score_b smallint not null default 0 check (score_b >= 0),
  state_snapshot jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  ended_at timestamptz
);

comment on table public.games is
  'Партии PuzzleStow. player_b_id = null для матчей против детерминированного движка/бота. state_snapshot хранит актуальный срез доски для быстрого чтения.';
comment on column public.games.container_rows is
  'Высота контейнера: 11 для UnderLodar/rated и Sandbox, 10 для старших рангов. Ширина всегда 15.';

create index idx_games_player_a on public.games(player_a_id);
create index idx_games_player_b on public.games(player_b_id);
create index idx_games_status on public.games(status);

alter table public.games enable row level security;

create policy "Participants view their games"
  on public.games for select
  using (auth.uid() = player_a_id or auth.uid() = player_b_id or public.is_admin());

-- 3. Журнал ходов.
--    sequence_no + unique (game_id, sequence_no) — защита от гонок при
--    одновременной записи двух ходов: второй insert упадёт, а не перезапишет
--    состояние партии (в отличие от полной перезаписи JSON).
create table public.moves (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  sequence_no integer not null check (sequence_no >= 1),
  side text not null check (side in ('A', 'B')),
  requested_by_side text not null check (requested_by_side in ('A', 'B')),
  figure_id smallint not null references public.figures(id),
  orientation smallint not null check (orientation in (0, 90, 180, 270)),
  notation text not null,
  overhang_ratio numeric(4,3) not null default 0,
  status text not null default 'valid'
    check (status in ('valid', 'pending_fair_play', 'rejected', 'sealed_exit_loss')),
  closed_rows smallint[] not null default '{}',
  duration_ms integer,
  created_at timestamptz not null default now(),
  unique (game_id, sequence_no)
);

comment on table public.moves is
  'Пошаговая запись отгрузок партии для реплея, аудита правил и привязки fair play.';
comment on column public.moves.notation is
  'Канон нотации: [id фигуры, 2 цифры][точка 1][точка 2], например 10A12C14. Точка 1 — левая точка исходной фигуры; фигуры не зеркалятся.';
comment on column public.moves.requested_by_side is
  'Сторона, запросившая фигуру. Для practice/tg_practice может отличаться от side (движок просит, игрок ставит).';
comment on column public.moves.overhang_ratio is
  'Доля навеса, при которой срабатывает fair play (>0.5 требует двустороннего подтверждения).';

create index idx_moves_game_id on public.moves(game_id);

alter table public.moves enable row level security;

create policy "Participants view game moves"
  on public.moves for select
  using (
    exists (
      select 1 from public.games g
      where g.id = moves.game_id
        and (g.player_a_id = auth.uid() or g.player_b_id = auth.uid() or public.is_admin())
    )
  );

-- 4. Подтверждения fair play (1:1 с moves.id) — исключение нависания >50 %.
create table public.fair_play_confirmations (
  id uuid primary key default gen_random_uuid(),
  move_id uuid not null unique references public.moves(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  player_a_approved_at timestamptz,
  player_b_approved_at timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.fair_play_confirmations is
  'Двустороннее подтверждение хода с нависанием >50 % (UC-13). Одна строка на ход.';

alter table public.fair_play_confirmations enable row level security;

create policy "Participants view fair play confirmations"
  on public.fair_play_confirmations for select
  using (
    exists (
      select 1 from public.moves m
      join public.games g on g.id = m.game_id
      where m.id = fair_play_confirmations.move_id
        and (g.player_a_id = auth.uid() or g.player_b_id = auth.uid() or public.is_admin())
    )
  );
