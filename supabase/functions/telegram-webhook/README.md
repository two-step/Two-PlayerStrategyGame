# telegram-webhook

Приёмник обновлений @puzzlestow_bot. Проверяет `x-telegram-bot-api-secret-token`,  
и дедуплицирует `update_id`, загружает/сохраняет сессию в `tg_bot_sessions.state`  
и вызывает тот же `bot/handlers.ts`, что и локальный long polling.

## Развёртывание

Команды выполняются в корне репозитория (там лежит `supabase/config.toml`). Supabase CLI не
установлен глобально, поэтому примеры ниже используют `npx --yes supabase ...`. Проект уже
привязан (`supabase link`), поэтому `--remote` не нужен; если привязки нет, используйте форму
`--remote=<ref>` именно со знаком `=`.

1. Применить миграции к рабочему проекту:
   - `20261204233000_expand_tg_bot_sessions.sql` — `tg_bot_updates` и `tg_bot_sessions.state`;
     без неё webhook падает с `Could not find the table 'public.tg_bot_updates'`.
   - `20261205230000_create_tg_bot_topics.sql` — постоянные id трёх тем в личке.
   - `20261211150000_create_tg_bot_langs.sql` — таблица `tg_bot_langs` для явного выбора `/lang`;
     без неё кнопки языка перестанут сохраняться между партиями.

   Проще всего: Supabase Dashboard → SQL Editor → New query, вставить содержимое файла и Run.
   Через CLI: `npx --yes supabase db push`.
2. Включить темы в приватном чате (один раз):
   ```powershell
   pwsh -File tools/telegram/enable_topics.ps1
   ```
   Скрипт читает `BOT_TOKEN` из окружения или `.env.local`, вызывает `setMySettings`
   и проверяет `getMe.has_topics_enabled`. Без этого шага бот останется в обычном чате.
3. Задать секреты (значения не коммитить):
   ```bash
   npx --yes supabase secrets set \
     BOT_TOKEN=<токен_из_.env.local> \
     TELEGRAM_WEBHOOK_SECRET=<новый_секрет>
   ```
   `SUPABASE_URL` и `SUPABASE_SERVICE_ROLE_KEY` предоставляются средой Edge Functions.
4. Задеплоить:
   ```bash
   npx --yes supabase functions deploy telegram-webhook
   ```
5. Настроить вебхук у Telegram:
   ```bash
   curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
     -d "url=https://ioogpxkyckukduzzvjot.supabase.co/functions/v1/telegram-webhook" \
     -d "secret_token=<TELEGRAM_WEBHOOK_SECRET>" \
     -d 'allowed_updates=["message","callback_query","widget_query","my_chat_member"]'
   ```
   Проверка: `getWebhookInfo` должен показать тот же URL и `has_custom_certificate: false`.
   `widget_query` в `allowed_updates` можно оставить для совместимости со старыми сообщениями.
   `my_chat_member` нужен, чтобы бот поздоровался сразу после добавления в `@puzzlestow_chat`;
   без него приветствие теряется на входе. Изменённый список вступает в силу только после
   повторного `setWebhook`.
   С 2026-12-11 ход показывается тремя PNG-сообщениями (контейнеры, выбранная figure,
   доступные figure), которые отправляются через `sendPhoto` и обновляются через
   `editMessageMedia`. Bot API по-прежнему отклоняет `sendWidget`
   (`INPUT_MEDIA_WIDGET_NOT_ALLOWED`), поэтому новых виджетов бот не создаёт; старые
   widget/rich-сообщения удаляются при первом же обновлении хода. PNG генерируются
   синхронно (`bot/png.ts`, stored DEFLATE): `CompressionStream` в Deno блокировался
   без заранее запущенного чтения и карточки тихо не отправлялись. Вопрос хода печатается
   один раз — в caption под картинкой выбранной figure; запрос первой figure тоже один
   (`youOrder`). Ходы принимаются только строгой нотацией.

## Локальный режим

`npm run bot` остаётся на long polling и `MemorySessionStore` — для разработки.  
При переходе на вебхук убедиться, что старый процесс остановлен: Telegram будет  
доставлять обновления только на webhook URL.

## Границы

- Приватные чаты: `telegram_user_id == chat_id`. Групповой relay — отдельное решение.
- Файл `bot/figures.fixture.ts` сгенерирован из `tests/fixtures/otgruzka_figures.json`;  
  тест следит, чтобы они не разошлись.
- Функция не судит правила 44a–h: она вызывает уже существующий движок  
  `src/engine/rules.ts` через бот-код. Серверная авторитетность здесь — тема  
  следующего этапа (`game-write`).
