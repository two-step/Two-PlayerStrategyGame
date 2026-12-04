# game-write Edge Function

Серверный шлюз записи для таблиц `games`, `moves` и `fair_play_confirmations`.

Браузер не имеет INSERT/UPDATE-политик на эти таблицы. Все изменения идут через эту функцию с `service_role`, ключ которого никогда не попадает в клиент. `supabase/config.toml` включает `verify_jwt = true`, поэтому вызов без токена Supabase Auth отклоняется ещё шлюзом; функция дополнительно проверяет токен через `auth.getUser()`.

## Что проверяется

- JWT и статус аккаунта (`is_active`);
- роль `Administrator` или участие в партии (`player_a_id` / `player_b_id`);
- структура payload: режим, размер контейнера, UUID, номер хода, идентификатор фигуры 1–27, ориентация, нотация, доля навеса, счёт;
- `state_snapshot` **не принимается от клиента** — функция сама выводит его из журнала `moves`.

## Что НЕ проверяется

Правила 44a–h, fair play >50 %, таймеры и легальность конкретной установки по-прежнему остаются в клиентском движке. `src/engine/rules.ts` прямо помечен как клиентская аппроксимация, поэтому объявлять его серверным источником истины здесь нельзя без отдельного решения. Эта функция — шлюз записи с авторизацией, а не серверный арбитр правил.

## Вызов

```
POST /functions/v1/game-write
Authorization: Bearer <supabase access token>
Content-Type: application/json
```

Поддерживаемые `action`:

- `create_game` — `{ mode, container_rows, player_a_id, player_b_id? }`
- `submit_move` — `{ game_id, sequence_no, side, requested_by_side, figure_id, orientation, notation, overhang_ratio, status?, closed_rows?, duration_ms? }`
- `finish_game` — `{ game_id, winner_side, score_a, score_b, reason? }`
- `respond_fair_play` — `{ confirmation_id, decision: 'approve' | 'decline', side? }` (`side` обязателен только для администратора, не являющегося участником)

При `status: 'pending_fair_play'` функция дополнительно создаёт строку `fair_play_confirmations`.

## Деплой

```bash
supabase link --project-ref ioogpxkyckukduzzvjot
supabase functions deploy game-write
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` и `SUPABASE_SERVICE_ROLE_KEY` подставляются средой Edge Functions автоматически. Если функция вызывается через Supabase CLI локально, убедитесь, что переменные окружения заданы локально; секрет `service_role` не должен попадать в `.env.local` фронтенда или в бандл.

## Тесты

Чистая логика валидации лежит в `logic.ts` и покрывается `tests/unit/edge-function-game-write.test.ts` обычным `npm test`. Файл `index.ts` — тонкая Deno-обвязка и в Node-тестах не запускается.
