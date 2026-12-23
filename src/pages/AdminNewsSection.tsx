// AdminNewsSection — NEWS LINE editor (admin-only site content).
//
// Purpose: the administrator enters, per news item, a title and an HTML body for
// each viewing language (BY/RU/EN), controls the ticker order and visibility, and
// publishes it live: the public ticker shows the title for the visitor's language
// and opens the body in a popup (src/components/NewsTicker.tsx).
//
// Preconditions:
// - The signed-in account is an Administrator; RLS (is_admin()) enforces writes
//   even if this component is bypassed.
// - Migration 20261222120000 added title_<lang>/body_html_<lang>; without it the
//   list load reports the missing-column error instead of pretending to work.
//
// Postconditions:
// - Save/Delete/Add only update local state after the server accepted the write;
//   a rejection surfaces as an error string and leaves the row untouched.
// - `message` (NOT NULL, legacy ticker text) is kept in sync from the first
//   non-empty title by deriveNewsMessage.
//
// Invariants:
// - HTML is stored as typed and sanitized only at render time (src/lib/news.ts).
// - No default exports, no classes, no enum (AGENTS.md §5).

import { useEffect, useState } from 'react'
import { C } from '../lib/palette'
import { useLang } from '../lib/I18nContext'
import { supabase } from '../lib/supabaseClient'
import {
  NEWS_ADMIN_SELECT_COLUMNS, NEWS_LANG_TABS, deriveNewsMessage, newsBody, newsBodyPatch,
  newsTitle, newsTitlePatch, type NewsItemRow, type NewsLangSuffix, type NewsMessage,
} from '../lib/news'

/** Per-language fields of a news item being created. */
interface NewsDraft {
  title_be: string
  title_ru: string
  title_en: string
  body_html_be: string
  body_html_ru: string
  body_html_en: string
}

const EMPTY_DRAFT: NewsDraft = {
  title_be: '', title_ru: '', title_en: '',
  body_html_be: '', body_html_ru: '', body_html_en: '',
}

const inputStyle: React.CSSProperties = {
  background: C.graphite, border: `1px solid ${C.steelDim}`, color: C.deck,
  fontSize: 13, padding: '7px 10px', width: '100%', outline: 'none', fontFamily: 'inherit',
}
const textareaStyle: React.CSSProperties = {
  ...inputStyle, fontFamily: "'JetBrains Mono', monospace", fontSize: 12, resize: 'vertical',
}
const sectionTitleStyle: React.CSSProperties = {
  color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 4,
}
const hintStyle: React.CSSProperties = { color: C.steelDim, fontSize: 12, marginBottom: 10 }
const errorStyle: React.CSSProperties = { color: C.red, fontSize: 12, marginTop: 8 }

/** Renders the NEWS LINE section of the admin page. */
export function AdminNewsSection() {
  const { t } = useLang()
  const [rows, setRows] = useState<NewsItemRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    supabase.from('news_items').select(NEWS_ADMIN_SELECT_COLUMNS).order('sort_order').then(({ data, error: loadError }) => {
      if (cancelled) return
      setLoading(false)
      if (loadError !== null) { setError(loadError.message); return }
      setRows((data as NewsItemRow[]) ?? [])
    })
    return () => { cancelled = true }
  }, [])

  const patch = (id: string, next: Partial<NewsItemRow>): void =>
    setRows(current => current.map(row => (row.id === id ? { ...row, ...next } : row)))

  const save = async (id: string): Promise<void> => {
    const row = rows.find(item => item.id === id)
    if (row === undefined) return
    setSavingId(id)
    const { error: saveError } = await supabase.from('news_items').update({
      ...cleanNewsFields(row), message: deriveNewsMessage(row),
      is_active: row.is_active, sort_order: row.sort_order, updated_at: new Date().toISOString(),
    }).eq('id', id)
    setSavingId(null)
    if (saveError !== null) setError(saveError.message)
  }

  const remove = async (id: string): Promise<void> => {
    const { error: deleteError } = await supabase.from('news_items').delete().eq('id', id)
    if (deleteError !== null) { setError(deleteError.message); return }
    setRows(current => current.filter(row => row.id !== id))
  }

  const add = async (draft: NewsDraft): Promise<boolean> => {
    if (adding) return false
    const message = deriveNewsMessage({ message: '', ...draft })
    if (message === '') { setAddError(t('At least one title is required')); return false }
    setAdding(true)
    setAddError(null)
    const { data, error: insertError } = await supabase.from('news_items')
      .insert({ ...cleanNewsFields(draft), message, sort_order: rows.length })
      .select(NEWS_ADMIN_SELECT_COLUMNS).single()
    setAdding(false)
    if (insertError !== null) { setAddError(insertError.message); return false }
    setRows(current => [...current, data as NewsItemRow])
    return true
  }

  return (
    <div style={{ border: `1px solid ${C.cyan}28`, background: C.graphite2 }} className="p-6">
      <p style={sectionTitleStyle}>{t('NEWS LINE')}</p>
      <p style={hintStyle}>{t('Items for the news-line ticker. Shown live in the ticker bar under the nav on every page.')}</p>
      <p style={hintStyle}>{t('Each language has its own title and HTML content. The ticker shows the title for the visitor’s language; clicking it opens the content in a popup.')}</p>
      {loading ? <p style={{ color: C.steel, fontSize: 13 }}>{t('Loading…')}</p> : (
        <div className="flex flex-col mb-4">
          {rows.map(row => (
            <NewsItemEditor key={row.id} row={row} saving={savingId === row.id}
              onPatch={patch} onSave={save} onRemove={remove} />
          ))}
          {rows.length === 0 && <p style={{ color: C.steelDim, fontSize: 13 }}>{t('No news items yet.')}</p>}
        </div>
      )}
      {error !== null && <p style={errorStyle}>{error}</p>}
      <NewsAddForm onAdd={add} adding={adding} error={addError} />
    </div>
  )
}

/** One existing item: order/visibility, language tabs, title and HTML body. */
function NewsItemEditor({ row, saving, onPatch, onSave, onRemove }: {
  row: NewsItemRow
  saving: boolean
  onPatch: (id: string, next: Partial<NewsItemRow>) => void
  onSave: (id: string) => void
  onRemove: (id: string) => void
}) {
  const { t } = useLang()
  const [suffix, setSuffix] = useState<NewsLangSuffix>('be')
  return (
    <div style={{ border: `1px solid ${C.steelDim}30`, background: C.graphite, marginBottom: 10 }} className="p-3">
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <input type="number" aria-label={t('Sort order')} style={{ ...inputStyle, width: 72 }}
          value={row.sort_order} onChange={e => onPatch(row.id, { sort_order: Number(e.target.value) })} />
        <button type="button" aria-pressed={row.is_active} onClick={() => onPatch(row.id, { is_active: !row.is_active })}
          style={activeButtonStyle(row.is_active)}>{row.is_active ? `✓ ${t('Active')}` : t('Active')}</button>
        <div className="flex-1" />
        <button type="button" onClick={() => onSave(row.id)} disabled={saving} style={saveButtonStyle}>
          {saving ? '…' : t('Save')}
        </button>
        <button type="button" onClick={() => onRemove(row.id)} style={deleteButtonStyle}>{t('Delete')}</button>
      </div>
      <NewsLangTabs value={suffix} onChange={setSuffix} filled={rowFilled(row)} />
      <NewsFields title={row[`title_${suffix}`] ?? ''} body={row[`body_html_${suffix}`] ?? ''}
        onTitle={value => onPatch(row.id, newsTitlePatch(suffix, value))}
        onBody={value => onPatch(row.id, newsBodyPatch(suffix, value))} />
    </div>
  )
}

/** New item form: same per-language fields, all languages kept in one draft. */
function NewsAddForm({ onAdd, adding, error }: {
  onAdd: (draft: NewsDraft) => Promise<boolean>
  adding: boolean
  error: string | null
}) {
  const { t } = useLang()
  const [draft, setDraft] = useState<NewsDraft>(EMPTY_DRAFT)
  const [suffix, setSuffix] = useState<NewsLangSuffix>('be')
  const submit = async (): Promise<void> => { if (await onAdd(draft)) setDraft(EMPTY_DRAFT) }
  return (
    <div style={{ borderTop: `1px solid ${C.steelDim}30`, paddingTop: 14 }}>
      <p style={{ ...sectionTitleStyle, marginBottom: 8 }}>{t('Add news item')}</p>
      <NewsLangTabs value={suffix} onChange={setSuffix} filled={draftFilled(draft)} />
      <NewsFields title={draft[`title_${suffix}`]} body={draft[`body_html_${suffix}`]}
        onTitle={value => setDraft(current => draftWith(current, 'title', suffix, value))}
        onBody={value => setDraft(current => draftWith(current, 'body_html', suffix, value))} />
      <div className="flex justify-end mt-2">
        <button type="button" onClick={submit} disabled={adding} style={addButtonStyle}>
          {adding ? '…' : t('Add')}
        </button>
      </div>
      {error !== null && <p style={errorStyle}>{error}</p>}
    </div>
  )
}

/** Language switcher with a dot for every language that already has text. */
function NewsLangTabs({ value, onChange, filled }: {
  value: NewsLangSuffix
  onChange: (suffix: NewsLangSuffix) => void
  filled: Record<NewsLangSuffix, boolean>
}) {
  return (
    <div className="flex gap-1 mb-2">
      {NEWS_LANG_TABS.map(tab => {
        const active = tab.suffix === value
        return (
          <button key={tab.suffix} type="button" aria-pressed={active} onClick={() => onChange(tab.suffix)}
            style={{
              fontSize: 11, fontFamily: "'JetBrains Mono', monospace", letterSpacing: '0.06em',
              padding: '4px 10px', cursor: 'pointer',
              color: active ? C.graphite : filled[tab.suffix] ? C.cyan : C.steel,
              background: active ? C.cyan : 'transparent',
              border: `1px solid ${active ? C.cyan : `${C.steelDim}60`}`,
            }}>{tab.label}{filled[tab.suffix] ? ' •' : ''}</button>
        )
      })}
    </div>
  )
}

/** Title + HTML body inputs for the selected language. */
function NewsFields({ title, body, onTitle, onBody }: {
  title: string
  body: string
  onTitle: (value: string) => void
  onBody: (value: string) => void
}) {
  const { t } = useLang()
  return (
    <div className="flex flex-col gap-2">
      <input style={inputStyle} value={title} onChange={e => onTitle(e.target.value)}
        placeholder={t('news title')} aria-label={t('News title')} />
      <textarea style={textareaStyle} value={body} onChange={e => onBody(e.target.value)}
        rows={4} spellCheck={false} placeholder={t('news content (HTML)')} aria-label={t('News content (HTML)')} />
      <p style={{ color: C.steelDim, fontSize: 11 }}>{t('HTML is allowed in the content. It is sanitized before it reaches visitors.')}</p>
    </div>
  )
}

/** True per language when the row already has a title or a body. */
function rowFilled(row: NewsItemRow): Record<NewsLangSuffix, boolean> {
  const filled: Record<NewsLangSuffix, boolean> = { be: false, ru: false, en: false }
  for (const tab of NEWS_LANG_TABS) {
    filled[tab.suffix] = newsTitle(row, tab.suffix) !== '' || newsBody(row, tab.suffix).trim() !== ''
  }
  return filled
}

/** True per language when the draft already has a title or a body. */
function draftFilled(draft: NewsDraft): Record<NewsLangSuffix, boolean> {
  const filled: Record<NewsLangSuffix, boolean> = { be: false, ru: false, en: false }
  for (const tab of NEWS_LANG_TABS) {
    filled[tab.suffix] = (draft[`title_${tab.suffix}`].trim() || draft[`body_html_${tab.suffix}`].trim()) !== ''
  }
  return filled
}

/** Copies one edited field into the draft (computed key kept in one place). */
function draftWith(draft: NewsDraft, field: 'title' | 'body_html', suffix: NewsLangSuffix, value: string): NewsDraft {
  const key = `${field}_${suffix}` as keyof NewsDraft
  return { ...draft, [key]: value }
}

/** Turns empty editor values into null so the database stores "absent", not "". */
function cleanNewsFields(source: Partial<NewsMessage>): Record<keyof NewsDraft, string | null> {
  const clean = (value?: string | null): string | null => {
    const text = (value ?? '').trim()
    return text === '' ? null : text
  }
  return {
    title_be: clean(source.title_be), title_ru: clean(source.title_ru), title_en: clean(source.title_en),
    body_html_be: clean(source.body_html_be), body_html_ru: clean(source.body_html_ru),
    body_html_en: clean(source.body_html_en),
  }
}

const saveButtonStyle: React.CSSProperties = {
  color: C.cyan, fontSize: 12, border: `1px solid ${C.cyan}50`, padding: '6px 10px', background: `${C.cyan}10`, cursor: 'pointer',
}
const deleteButtonStyle: React.CSSProperties = {
  color: C.red, fontSize: 12, border: `1px solid ${C.red}50`, padding: '6px 10px', background: 'transparent', cursor: 'pointer',
}
const addButtonStyle: React.CSSProperties = {
  color: C.graphite, background: C.cyan, fontSize: 12, fontWeight: 600, padding: '7px 16px', border: 'none', cursor: 'pointer',
}

function activeButtonStyle(active: boolean): React.CSSProperties {
  return {
    color: active ? C.graphite : C.steel, background: active ? C.cyan : 'transparent',
    border: `1px solid ${active ? C.cyan : C.steelDim}`, fontSize: 11, padding: '5px 10px', cursor: 'pointer',
  }
}
