-- 2026-11-25: добиваем расхождения между задеплоенной схемой public.users и
-- каноном v2 (PuzzleStow_MVP_DB_Schema_v2.docx §5.1).
--
-- Что и почему:
--
-- 1. agreed_to_terms_at теряет NOT NULL. Канон v2 объявляет колонку как
--    `agreed_to_terms_at timestamptz not null`, но authoritative-версия
--    handle_new_user() (миграция 20260908102500) вставляет её значение из
--    raw_user_meta_data БЕЗ coalesce(... , now()):
--        (new.raw_user_meta_data ->> 'agreed_to_terms_at')::timestamptz
--    Любая регистрация, где клиент не передал этот ключ в options.data, даёт
--    NULL и падает на NOT NULL — то есть аккаунт физически не создаётся.
--    Триггер писался под старую (nullable) колонку из 20260908101531, а
--    NOT NULL остался оттуда же. Снимаем ограничение: оно не защищает
--    инвариант, а ломает регистрацию. Дату согласия по-прежнему проставляет
--    клиент при регистрации.
--
--    Альтернатива (приведение триггера к канону v2 через
--    coalesce(..., now())) отклонена: 20260908102500 — задеплоенная миграция,
--    переписывать её задним числом нельзя, а новая версия функции здесь не
--    входит в согласованный объём правок.
--
-- 2. users_role_check. Канон v2 записывает это ограничение отдельной строкой
--    с продолжением, а не инлайн — на задеплоенную схему не влияет.
--    Оставлено как есть; правка была бы чисто косметической.
--
-- Инварианты после миграции:
-- - Значения agreed_to_terms_at у существующих строк не меняются.
-- - Новые регистрации без ключа agreed_to_terms_at в метаданных больше не
--   падают; колонка остаётся nullable до момента проставления даты клиентом.

alter table public.users
  alter column agreed_to_terms_at drop not null;

comment on column public.users.agreed_to_terms_at is
  'Timestamp of the mandatory terms/offer checkbox at registration (addendum §3). '
  'Nullable at the DB level: the deployed handle_new_user() seeds it from signUp() '
  'metadata without a coalesce fallback, so a NOT NULL here would abort signup. '
  'The client is responsible for supplying it.';
