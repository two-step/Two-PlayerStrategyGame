# tg-pvp — Telegram Mini App PvP (Edge Function)

Партия на двоих пользователей Telegram через Mini App (`/tg-pvp`) + зрители только для чтения.

## Что нужно применить

1. SQL: `supabase/migrations/20261214120000_create_tg_pvp.sql` — выполнить в Supabase SQL Editor
   (или psql). Добавляет режим `tg_pvp`, поля PvP-состояния в `games` и таблицу
   `tg_pvp_spectators`. Существующие таблицы (`games`, `moves`, `fair_play_confirmations`)
   переиспользуются как есть; `supabase db push` не использовать — история разошлась.
2. Функция: `npx --yes supabase functions deploy tg-pvp` (секреты `BOT_TOKEN`,
   `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL` уже настроены для `telegram-webhook`/`telegram-auth`).
3. Сайт: `npm run build` и выкладка `dist/` (новый роут `/tg-pvp`).
4. Бот: передеплой `telegram-webhook` (`npx --yes supabase functions deploy telegram-webhook`) —
   в меню и `/pvp` появилась кнопка Mini App.

## API

POST JSON `{ initData, action, ... }`. `initData` — `Telegram.WebApp.initData`, проверяется
HMAC-SHA256 (`secret_key = HMAC_SHA256(key="WebAppData", msg=BOT_TOKEN)`), свежесть `auth_date` ≤ 24 ч.

| action | тело | результат |
|---|---|---|
| `create` | — | новая партия `waiting`, вызывающий — игрок A, возвращает `state.code` |
| `join` | `code` | второй игрок становится B; если партия уже идёт/закончена — место зрителя |
| `state` | `gameId` | `{ role, side, state, players, spectators }` (поллинг) |
| `order` | `gameId, figureId` | заказ фигуры сопернику (стадия `order`) |
| `place` | `gameId, notation` | размещение заказанной фигуры (или заявка fair play) |
| `pass` | `gameId` | сдача: нет легальной установки |
| `respond_fair_play` | `gameId, decision: 'approve'\|'decline'` | вердикт по навесу >50 % |
| `review` | `gameId` | `{ bundle }` — канонический `puzzlestow-match-bundle` (промежуточная/конечная запись ходов; доступен игрокам и зрителям) |

Промежуточная и конечная запись ходов: `games.state_snapshot.review_bundle` обновляется на каждом
принятом ходе (через `buildReviewBundle`), а action `review` отдаёт тот же бандл по запросу.
Бандл совместим с загрузкой на сайте: Practice → «Загрузить партию для разбора…» (просмотр,
продолжение, замена ходов). Аналогичный бандл выдаёт бот `/review` и финальная карточка «Разбор».

Правила — общий движок `src/engine/rules.ts` (как в `game-write`): 15×11, 27 фигур у каждой
стороны, 5 закрытых рядов/столбцов — победа, 44d (запечатанный выход) — поражение поставившего,
навес >50 % — fair play (вето только при наличии чистой альтернативы), исчерпание груза — по счёту.
