-- Purpose: news ticker items gain a localized TITLE and an HTML BODY per viewing
-- language (BY/RU/EN). The ticker shows the title for the visitor's language;
-- clicking it opens a popup with that language's HTML content.
--
-- Invariants:
-- - `message` stays as the legacy/fallback ticker title. Rows created before this
--   migration keep working: the client falls back to `message` when no title for
--   the current language exists.
-- - Titles are short plain text (title_<lang>), bodies are HTML (body_html_<lang>).
--   HTML is sanitized client-side (src/lib/news.ts, DOMPurify allow-list) before
--   it is rendered — the database stores what the administrator typed.
-- - Writes stay admin-only (the existing "Admins manage news items" FOR ALL
--   policy); the public SELECT policy from 20261119120000 applies unchanged.
-- - Additive and idempotent: safe to re-run.

alter table public.news_items
  add column if not exists title_ru text,
  add column if not exists title_be text,
  add column if not exists title_en text,
  add column if not exists body_html_ru text,
  add column if not exists body_html_be text,
  add column if not exists body_html_en text;

comment on column public.news_items.title_ru is
  'Russian ticker title; null falls back to message and then to another language.';
comment on column public.news_items.title_be is
  'Belarusian ticker title; null falls back to message and then to another language.';
comment on column public.news_items.title_en is
  'English ticker title; null falls back to message and then to another language.';
comment on column public.news_items.body_html_ru is
  'Russian news body as admin-entered HTML; sanitized before rendering.';
comment on column public.news_items.body_html_be is
  'Belarusian news body as admin-entered HTML; sanitized before rendering.';
comment on column public.news_items.body_html_en is
  'English news body as admin-entered HTML; sanitized before rendering.';

-- Backfill: every pre-existing item keeps its message as the title in all
-- three languages so the ticker looks exactly the same after the migration.
update public.news_items
set title_ru = coalesce(title_ru, message),
    title_be = coalesce(title_be, message),
    title_en = coalesce(title_en, message)
where title_ru is null or title_be is null or title_en is null;
