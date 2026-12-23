// news — localized news-ticker items (admin NEWS LINE → public ticker + popup).
//
// Purpose: one place that owns the news_items shape, the per-language title/body
// lookup and the HTML sanitizer, so the admin editor, the public hook and the
// ticker popup cannot drift apart.
//
// Preconditions:
// - `title_<lang>` / `body_html_<lang>` columns exist (migration 20261222120000);
//   rows without them (legacy data or an unapplied migration) still work through
//   `message` and empty bodies.
// - DOMPurify runs in a DOM (browser or jsdom); without a DOM `sanitizeNewsHtml`
//   degrades to an empty string instead of throwing.
//
// Postconditions:
// - `localizeNews` always returns a non-empty title for a row with a message.
// - `sanitizeNewsHtml` returns markup that cannot run scripts or event handlers.
//
// Invariants:
// - Pure functions only; no reads, no writes, no default exports, no classes,
//   no enum (AGENTS.md §5).

import DOMPurify, { type Config } from "dompurify"
import { DEFAULT_LANG, type Lang } from "./i18n"

/** Column suffix used by the localized title/body columns. */
export type NewsLangSuffix = "be" | "ru" | "en"

/** One public news row: legacy message plus optional per-language content. */
export interface NewsMessage {
  id: string
  message: string
  title_be?: string | null
  title_ru?: string | null
  title_en?: string | null
  body_html_be?: string | null
  body_html_ru?: string | null
  body_html_en?: string | null
}

/** Full admin row: public fields plus ticker ordering/visibility. */
export interface NewsItemRow extends NewsMessage {
  is_active: boolean
  sort_order: number
}

/** A news item resolved for one viewing language. `bodyHtml` is still unsanitized. */
export interface LocalizedNews {
  id: string
  title: string
  bodyHtml: string
}

/** Public ticker select: every localized column the popup can display. */
export const NEWS_SELECT_COLUMNS =
  "id, message, title_be, title_ru, title_en, body_html_be, body_html_ru, body_html_en"

/** Admin select: public columns plus ticker visibility/order. */
export const NEWS_ADMIN_SELECT_COLUMNS = `${NEWS_SELECT_COLUMNS}, is_active, sort_order`

/** Legacy select used when the translation migration is not applied yet. */
export const NEWS_LEGACY_SELECT_COLUMNS = "id, message"

/** Admin editor language tabs, default site language first. */
export const NEWS_LANG_TABS: { lang: Lang; label: string; suffix: NewsLangSuffix }[] = [
  { lang: "BY", label: "BY", suffix: "be" },
  { lang: "RU", label: "RU", suffix: "ru" },
  { lang: "EN", label: "EN", suffix: "en" },
]

/** Maps a viewing language to its news column suffix. */
export function newsLangSuffix(lang: Lang): NewsLangSuffix {
  if (lang === "RU") return "ru"
  if (lang === "BY") return "be"
  return "en"
}

/** True when a Supabase error means "this column does not exist yet" (42703). */
export function isMissingNewsColumn(error: { code?: string; message: string } | null): boolean {
  if (error === null) return false
  return error.code === "42703" || /column .* does not exist/i.test(error.message)
}

/** Reads the title for one language, or an empty string when absent. */
export function newsTitle(row: NewsMessage, suffix: NewsLangSuffix): string {
  return (row[`title_${suffix}`] ?? "").trim()
}

/** Reads the HTML body for one language, or an empty string when absent. */
export function newsBody(row: NewsMessage, suffix: NewsLangSuffix): string {
  return row[`body_html_${suffix}`] ?? ""
}

/** Type-safe patch for one localized title (computed keys stay out of call sites). */
export function newsTitlePatch(suffix: NewsLangSuffix, value: string): Partial<NewsItemRow> {
  if (suffix === "be") return { title_be: value }
  if (suffix === "ru") return { title_ru: value }
  return { title_en: value }
}

/** Type-safe patch for one localized HTML body. */
export function newsBodyPatch(suffix: NewsLangSuffix, value: string): Partial<NewsItemRow> {
  if (suffix === "be") return { body_html_be: value }
  if (suffix === "ru") return { body_html_ru: value }
  return { body_html_en: value }
}

/** Language order for fallbacks: requested → site default → RU → EN. */
function fallbackOrder(lang: Lang): NewsLangSuffix[] {
  const order: NewsLangSuffix[] = [newsLangSuffix(lang), newsLangSuffix(DEFAULT_LANG), "ru", "en"]
  return order.filter((suffix, i) => order.indexOf(suffix) === i)
}

/**
 * Resolves one item for a viewing language.
 * Precondition: `row` came from news_items (public or admin select).
 * Postcondition: title is never empty when the row has a message; the body is
 * the first non-empty translation in fallback order (still unsanitized).
 * Invariant: no cross-language mixing — the body falls back independently of the title.
 */
export function localizeNews(row: NewsMessage, lang: Lang): LocalizedNews {
  const order = fallbackOrder(lang)
  const title = order.map(suffix => newsTitle(row, suffix)).find(Boolean) ?? row.message.trim()
  const bodyHtml = order.map(suffix => newsBody(row, suffix)).find(html => html.trim() !== "") ?? ""
  return { id: row.id, title, bodyHtml }
}

/** Tags the popup may render. Deliberately no forms, frames or media embeds. */
const ALLOWED_TAGS = [
  "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "small", "sub", "sup", "mark",
  "ul", "ol", "li", "blockquote", "code", "pre",
  "h1", "h2", "h3", "h4", "h5", "h6",
  "a", "img", "figure", "figcaption",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
  "span", "div",
]

/** Attributes kept on allowed tags. `style`, `class`, `id` and handlers are dropped. */
const ALLOWED_ATTR = ["href", "title", "src", "alt", "width", "height", "colspan", "rowspan"]

const SANITIZE_CONFIG: Config = {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  ALLOW_ARIA_ATTR: false,
  ALLOW_DATA_ATTR: false,
  FORBID_TAGS: ["style", "script", "iframe", "object", "embed", "form", "input", "button"],
  FORBID_ATTR: ["style", "class", "id", "target", "srcset"],
}

/**
 * Sanitizes admin-entered news HTML for rendering with dangerouslySetInnerHTML.
 * Preconditions: `html` is untrusted admin input.
 * Postconditions: scripts, event handlers, styles and dangerous URLs are removed;
 * empty input or a missing DOM yields "" (never throws).
 * Invariant: the allow-list above is the only source of truth — callers never
 * pass their own DOMPurify config.
 */
export function sanitizeNewsHtml(html: string): string {
  if (html.trim() === "") return ""
  if (typeof window === "undefined") return ""
  return DOMPurify.sanitize(html, SANITIZE_CONFIG)
}

/**
 * Keeps the legacy `message` column meaningful (it is NOT NULL).
 * Precondition: at least one title field may be filled.
 * Postcondition: first non-empty title in BY → RU → EN → message order.
 * Invariant: never invents text; returns "" only when every title is empty.
 */
export function deriveNewsMessage(row: Pick<NewsItemRow, "message" | "title_be" | "title_ru" | "title_en">): string {
  const candidates = [row.title_be, row.title_ru, row.title_en, row.message]
  return candidates.map(value => (value ?? "").trim()).find(Boolean) ?? ""
}
