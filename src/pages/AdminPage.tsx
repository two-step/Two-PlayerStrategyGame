import { type Session } from '@supabase/supabase-js'
import { type PuzzleStowProfile, supabase } from '../lib/supabaseClient'
import { useLang } from '../lib/I18nContext'
import { C } from '../lib/palette'
import { useState, useEffect } from 'react'

// ── Admin Page — flexible/auxiliary site content, Administrator role only ─────
// Env variables, music tracks, and news-line items are admin-entered data and
// all three are consumed live (TO_DO 29): the public player resolves per-page
// tracks from music_tracks, the news ticker renders news_items under the nav.
// Access is enforced twice: this component hides the page from non-Administrators,
// and the app_config/music_tracks/news_items write RLS policies (is_admin())
// refuse writes from anyone else regardless of what the client sends (public
// SELECT was opened by migration 20261119120000 so visitors can read music/news).
/** Render administration controls for an administrator. */
export function AdminPage({ session, profile }: { session: Session | null; profile: PuzzleStowProfile | null }) {
  const { t } = useLang()
  if (!session || !profile) {
    return (
      <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }} className="flex items-center justify-center">
        <p style={{ color: C.steel, fontSize: 14 }}>{t('Sign in required.')}</p>
      </div>
    )
  }
  if (profile.role !== 'Administrator') {
    return (
      <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }} className="flex items-center justify-center">
        <p style={{ color: C.red, fontSize: 14 }}>{t('This page is restricted to Administrators.')}</p>
      </div>
    )
  }
  return (
    <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }}>
      <div className="max-w-4xl mx-auto px-4 md:px-6 py-14">
        <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">ADMIN</p>
        <h1 style={{ color: C.deck }} className="text-3xl font-bold mb-10">{t('Site Content')}</h1>
        <AdminEnvSection />
        <AdminConfigSection />
        <AdminUsersSection />
        <AdminMusicSection />
        <AdminNewsSection />
      </div>
    </div>
  )
}

interface ConfigRow { key: string; value: string | null; description: string | null }

function AdminConfigSection() {
  const { t } = useLang()
  const [rows, setRows] = useState<ConfigRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [newKey, setNewKey] = useState('')
  const [newValue, setNewValue] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  useEffect(() => {
    // Initial state is loading=true/error=null; fetchRows deps are [].
    supabase.from('app_config').select('key, value, description').order('key').then(({ data, error }) => {
      setLoading(false)
      if (error) { setError(error.message); return }
      setRows((data as ConfigRow[]) ?? [])
    })
  }, [])

  const updateRow = (key: string, patch: Partial<ConfigRow>) => setRows(rs => rs.map(r => (r.key === key ? { ...r, ...patch } : r)))

  const save = async (key: string) => {
    const row = rows.find(r => r.key === key)
    if (!row) return
    setSavingKey(key)
    const { error } = await supabase.from('app_config')
      .update({ value: row.value, description: row.description, updated_at: new Date().toISOString() })
      .eq('key', key)
    setSavingKey(null)
    if (error) setError(error.message)
  }

  const remove = async (key: string) => {
    const { error } = await supabase.from('app_config').delete().eq('key', key)
    if (error) { setError(error.message); return }
    setRows(rs => rs.filter(r => r.key !== key))
  }

  const add = async () => {
    if (adding) return
    const k = newKey.trim()
    if (!k) { setAddError(t('Key is required')); return }
    if (rows.some(r => r.key === k)) { setAddError(t('Key already exists')); return }
    setAdding(true)
    setAddError(null)
    const { data, error } = await supabase.from('app_config')
      .insert({ key: k, value: newValue.trim() || null, description: newDesc.trim() || null })
      .select('key, value, description').single()
    setAdding(false)
    if (error) { setAddError(error.message); return }
    setRows(rs => [...rs, data as ConfigRow].sort((a, b) => a.key.localeCompare(b.key)))
    setNewKey(''); setNewValue(''); setNewDesc('')
  }

  const inp: React.CSSProperties = { background: C.graphite, border: `1px solid ${C.steelDim}`, color: C.deck, fontSize: 13, padding: '7px 10px', width: '100%', outline: 'none', fontFamily: 'inherit' }

  return (
    <div style={{ border: `1px solid ${C.cyan}28`, background: C.graphite2 }} className="p-6 mb-6">
      <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 4 }}>{t('CONFIG VARIABLES')}</p>
      <p style={{ color: C.steelDim, fontSize: 12, marginBottom: 16 }}>{t('Free-form key/value pairs for whatever needs parking without a schema change.')}</p>
      {loading ? <p style={{ color: C.steel, fontSize: 13 }}>{t('Loading…')}</p> : (
        <div className="flex flex-col gap-3 mb-4">
          {rows.map(row => (
            <div key={row.key} className="grid grid-cols-12 gap-2 items-start" style={{ borderBottom: `1px solid ${C.steelDim}20`, paddingBottom: 10 }}>
              <div className="col-span-3" style={{ color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13, paddingTop: 7, wordBreak: 'break-all' }}>{row.key}</div>
              <input className="col-span-4" style={inp} value={row.value ?? ''} onChange={e => updateRow(row.key, { value: e.target.value })} placeholder="value" />
              <input className="col-span-3" style={inp} value={row.description ?? ''} onChange={e => updateRow(row.key, { description: e.target.value })} placeholder="description" />
              <div className="col-span-2 flex gap-2">
                <button onClick={() => save(row.key)} disabled={savingKey === row.key} style={{ color: C.cyan, fontSize: 12, border: `1px solid ${C.cyan}50`, padding: '6px 10px', background: `${C.cyan}10`, cursor: 'pointer' }}>{savingKey === row.key ? '…' : t('Save')}</button>
                <button onClick={() => remove(row.key)} style={{ color: C.red, fontSize: 12, border: `1px solid ${C.red}50`, padding: '6px 10px', background: 'transparent', cursor: 'pointer' }}>{t('Delete')}</button>
              </div>
            </div>
          ))}
          {rows.length === 0 && <p style={{ color: C.steelDim, fontSize: 13 }}>{t('No config variables yet.')}</p>}
        </div>
      )}
      {error && <p style={{ color: C.red, fontSize: 12, marginBottom: 10 }}>{error}</p>}
      <div className="grid grid-cols-12 gap-2 items-start" style={{ borderTop: `1px solid ${C.steelDim}30`, paddingTop: 14 }}>
        <input className="col-span-3" style={inp} value={newKey} onChange={e => setNewKey(e.target.value)} placeholder={t('key')} />
        <input className="col-span-4" style={inp} value={newValue} onChange={e => setNewValue(e.target.value)} placeholder={t('value')} />
        <input className="col-span-3" style={inp} value={newDesc} onChange={e => setNewDesc(e.target.value)} placeholder={t('description')} />
        <button onClick={add} disabled={adding} className="col-span-2" style={{ color: C.graphite, background: C.cyan, fontSize: 12, fontWeight: 600, padding: '7px 10px', border: 'none', cursor: adding ? 'default' : 'pointer', opacity: adding ? 0.6 : 1 }}>{adding ? '…' : t('Add')}</button>
      </div>
      {addError && <p style={{ color: C.red, fontSize: 12, marginTop: 8 }}>{addError}</p>}
    </div>
  )
}

/**
 * TO_DO.docx 55 / UC-17 — the Administrator's user-moderation table.
 * Preconditions: rendered only inside AdminPage (role === 'Administrator').
 * Postconditions: every registered account is listed with its moderation status;
 * a toggle writes is_active to public.users and only changes local state after
 * the server accepts the update.
 * Invariants: the client never decides whether a user MAY be moderated — the
 * RLS policies and the guard trigger in migration 20261203220000 do that.
 */
function AdminUsersSection() {
  const { t } = useLang()
  const [rows, setRows] = useState<ModeratedUserRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    supabase.from('users')
      .select('id, name, nickname, role, game_qualification, is_active')
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled) return
        setLoading(false)
        if (error) { setError(error.message); return }
        setRows((data as ModeratedUserRow[]) ?? [])
      })
    return () => { cancelled = true }
  }, [])

  const setActive = async (row: ModeratedUserRow, isActive: boolean) => {
    setBusyId(row.id); setError(null)
    const { error } = await supabase.from('users').update({ is_active: isActive }).eq('id', row.id)
    setBusyId(null)
    if (error) { setError(error.message); return }
    setRows(rs => rs.map(r => (r.id === row.id ? { ...r, is_active: isActive } : r)))
  }

  const head: React.CSSProperties = { color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, letterSpacing: '0.08em' }
  return (
    <div style={{ border: `1px solid ${C.cyan}28`, background: C.graphite2 }} className="p-6 mb-6">
      <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 4 }}>{t('USER MODERATION')}</p>
      <p style={{ color: C.steelDim, fontSize: 12, marginBottom: 16 }}>{t('Registered accounts and their status (UC-17). Only Administrators can change it.')}</p>
      <div className="grid grid-cols-12 gap-2 mb-2 px-1">
        <span className="col-span-4" style={head}>{t('USER')}</span>
        <span className="col-span-2" style={head}>{t('QUALIFICATION')}</span>
        <span className="col-span-2" style={head}>{t('ROLE')}</span>
        <span className="col-span-2" style={head}>{t('STATUS')}</span>
        <span className="col-span-2" style={head}>{t('ACTION')}</span>
      </div>
      {loading ? <p style={{ color: C.steel, fontSize: 13 }}>{t('Loading…')}</p> : (
        <div className="flex flex-col gap-2 mb-3">
          {rows.map(row => (
            <div key={row.id} className="grid grid-cols-12 gap-2 items-center" style={{ borderBottom: `1px solid ${C.steelDim}20`, paddingBottom: 8 }}>
              <div className="col-span-4" style={{ color: C.deck, fontSize: 13, wordBreak: 'break-word' }}>{row.nickname || row.name}</div>
              <div className="col-span-2" style={{ color: C.steel, fontSize: 12 }}>{row.game_qualification}</div>
              <div className="col-span-2" style={{ color: C.steel, fontSize: 12 }}>{row.role}</div>
              <div className="col-span-2" style={{ color: row.is_active ? C.green : C.red, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>
                {row.is_active ? t('ACTIVE') : t('DEACTIVATED')}
              </div>
              <div className="col-span-2 flex items-center gap-2">
                <button onClick={() => setActive(row, !row.is_active)} disabled={busyId === row.id}
                  style={{ color: row.is_active ? C.red : C.green, fontSize: 11, border: `1px solid ${row.is_active ? C.red : C.green}50`, padding: '5px 8px', background: 'transparent', cursor: busyId === row.id ? 'default' : 'pointer' }}>
                  {busyId === row.id ? '…' : row.is_active ? t('Deactivate') : t('Activate')}
                </button>
              </div>
            </div>
          ))}
          {rows.length === 0 && <p style={{ color: C.steelDim, fontSize: 13 }}>{t('No users yet.')}</p>}
        </div>
      )}
      {error && <p style={{ color: C.red, fontSize: 12, marginTop: 8 }}>{error}</p>}
    </div>
  )
}

interface ModeratedUserRow {
  id: string
  name: string
  nickname: string | null
  role: string
  game_qualification: string
  is_active: boolean
}

// AdminMusicSection — TO_DO item 29: real assignment of music tracks to pages.
//
// Data model (music_tracks table, one row per track):
// - page = null        → the track sits in the library, available for assignment.
// - page = 'X'         → the track is assigned to page 'X' ('default' = the
//                        site-wide fallback theme).
// - is_current = true  → the assignment is active; the public player resolves
//                        exactly one track per page (see resolveMusicSrc).
// Assignment happens in a popup per page; the bundled PuzzleStow.mp3 remains
// the built-in fallback when a page has no assigned track.

interface MusicTrackRow { id: string; title: string; url: string | null; page: string | null; is_current: boolean; sort_order: number }

/** The admin "pages" for music assignment: the site-wide default plus every app page. */
const MUSIC_ASSIGN_PAGES = [
  'default', 'home', 'figures', 'rules', 'lore', 'play', 'practice',
  'sandbox', 'printplay', 'profile',
  ...(import.meta.env.DEV ? ['devtest' as const] : []),
] as const

/** The bundled fallback track for pages without an assignment. */
const BUNDLED_TRACK_CHOICE = 'bundled'

function AdminMusicSection() {
  const { t } = useLang()
  const [rows, setRows] = useState<MusicTrackRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editingPage, setEditingPage] = useState<string | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [newUrl, setNewUrl] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  useEffect(() => {
    // Initial state is loading=true/error=null; fetchRows deps are [].
    supabase.from('music_tracks').select('id, title, url, page, is_current, sort_order').order('sort_order').then(({ data, error }) => {
      setLoading(false)
      if (error) { setError(error.message); return }
      setRows((data as MusicTrackRow[]) ?? [])
    })
  }, [])

  const assignmentFor = (page: string): MusicTrackRow | undefined =>
    rows.find(r => r.page === page && r.is_current)

  /** Apply the admin's choice for `page`: assign `trackId`, or clear to bundled. */
  const applyAssignment = async (page: string, trackId: string): Promise<string | null> => {
    const cleared = rows.filter(r => r.page === page && r.id !== trackId)
    for (const r of cleared) {
      const { error: e } = await supabase.from('music_tracks')
        .update({ page: null, is_current: false, updated_at: new Date().toISOString() }).eq('id', r.id)
      if (e) return e.message
    }
    if (trackId === BUNDLED_TRACK_CHOICE) return null
    const { error: e } = await supabase.from('music_tracks')
      .update({ page, is_current: true, updated_at: new Date().toISOString() }).eq('id', trackId)
    return e ? e.message : null
  }

  const commitAssignment = async (page: string, trackId: string) => {
    const err = await applyAssignment(page, trackId)
    if (err) { setError(err); return }
    setRows(rs => rs.map(r => {
      if (r.page === page && r.id !== trackId) return { ...r, page: null, is_current: false }
      if (r.id === trackId && trackId !== BUNDLED_TRACK_CHOICE) return { ...r, page, is_current: true }
      return r
    }))
    setEditingPage(null)
  }

  const remove = async (id: string) => {
    const { error } = await supabase.from('music_tracks').delete().eq('id', id)
    if (error) { setError(error.message); return }
    setRows(rs => rs.filter(r => r.id !== id))
  }

  const add = async () => {
    if (adding) return
    if (!newTitle.trim()) { setAddError(t('Title is required')); return }
    setAdding(true)
    setAddError(null)
    const { data, error } = await supabase.from('music_tracks')
      .insert({ title: newTitle.trim(), url: newUrl.trim() || null, sort_order: rows.length })
      .select('id, title, url, page, is_current, sort_order').single()
    setAdding(false)
    if (error) { setAddError(error.message); return }
    setRows(rs => [...rs, data as MusicTrackRow])
    setNewTitle(''); setNewUrl('')
  }

  const inp: React.CSSProperties = { background: C.graphite, border: `1px solid ${C.steelDim}`, color: C.deck, fontSize: 13, padding: '7px 10px', width: '100%', outline: 'none', fontFamily: 'inherit' }

  return (
    <div style={{ border: `1px solid ${C.cyan}28`, background: C.graphite2 }} className="p-6 mb-6">
      <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 4 }}>{t('MUSIC TRACKS')}</p>
      <p style={{ color: C.steelDim, fontSize: 12, marginBottom: 16 }}>{t('Click a page to pick its track in a popup. Pages without a choice play the bundled PuzzleStow theme. Read live by the public player.')}</p>
      {loading ? <p style={{ color: C.steel, fontSize: 13 }}>{t('Loading…')}</p> : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-6">
            {MUSIC_ASSIGN_PAGES.map(p => {
              const cur = assignmentFor(p)
              return (
                <button key={p} onClick={() => setEditingPage(p)}
                  style={{ border: `1px solid ${cur ? C.cyan : C.steelDim}50`, background: cur ? `${C.cyan}10` : 'transparent', textAlign: 'left', padding: '8px 10px' }}>
                  <span style={{ display: 'block', color: cur ? C.cyan : C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.06em' }}>{p.toUpperCase()}</span>
                  <span style={{ display: 'block', color: C.deck, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {cur ? cur.title : t('PuzzleStow (bundled)')}
                  </span>
                </button>
              )
            })}
          </div>
          <p style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 10 }}>{t('TRACK LIBRARY')}</p>
          <div className="flex flex-col gap-3 mb-4">
            {rows.map(row => (
              <div key={row.id} className="grid grid-cols-12 gap-2 items-center" style={{ borderBottom: `1px solid ${C.steelDim}20`, paddingBottom: 10 }}>
                <div className="col-span-3" style={{ color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13, wordBreak: 'break-all' }}>
                  {row.title}
                  {row.page && <span style={{ display: 'block', color: C.cyan, fontSize: 10 }}>{t('plays on')} {row.page}</span>}
                </div>
                <div className="col-span-6" style={{ color: C.steelDim, fontSize: 12, wordBreak: 'break-all' }}>{row.url ?? t('no URL — track cannot play')}</div>
                <div className="col-span-3 flex justify-end">
                  <button onClick={() => remove(row.id)} style={{ color: C.red, fontSize: 12, border: `1px solid ${C.red}50`, padding: '6px 10px', background: 'transparent', cursor: 'pointer' }}>{t('Delete')}</button>
                </div>
              </div>
            ))}
            {rows.length === 0 && <p style={{ color: C.steelDim, fontSize: 13 }}>{t('No tracks yet — the bundled themes play.')}</p>}
          </div>
        </>
      )}
      {error && <p style={{ color: C.red, fontSize: 12, marginBottom: 10 }}>{error}</p>}
      <div className="grid grid-cols-12 gap-2 items-center" style={{ borderTop: `1px solid ${C.steelDim}30`, paddingTop: 14 }}>
        <input className="col-span-4" style={inp} value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder={t('title')} />
        <input className="col-span-5" style={inp} value={newUrl} onChange={e => setNewUrl(e.target.value)} placeholder={t('audio URL (https://… or /music/file.mp3 served from /public)')} />
        <button onClick={add} disabled={adding} className="col-span-3" style={{ color: C.graphite, background: C.cyan, fontSize: 12, fontWeight: 600, padding: '7px 10px', border: 'none', cursor: adding ? 'default' : 'pointer', opacity: adding ? 0.6 : 1 }}>{adding ? '…' : t('Add track')}</button>
      </div>
      {addError && <p style={{ color: C.red, fontSize: 12, marginTop: 8 }}>{addError}</p>}
      {editingPage !== null && (
        <MusicAssignPopup
          page={editingPage}
          currentId={assignmentFor(editingPage)?.id ?? BUNDLED_TRACK_CHOICE}
          tracks={rows.filter(r => r.page === null || r.page === editingPage)}
          onPick={commitAssignment}
          onClose={() => setEditingPage(null)}
        />
      )}
    </div>
  )
}

/** Popup for picking the track a page plays: bundled default or a library track. */
function MusicAssignPopup({ page, currentId, tracks, onPick, onClose }: {
  page: string; currentId: string
  tracks: MusicTrackRow[]
  onPick: (page: string, trackId: string) => Promise<void>
  onClose: () => void
}) {
  const { t } = useLang()
  const [choice, setChoice] = useState(currentId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setSaving(true)
    setError(null)
    await onPick(page, choice)
    setSaving(false)
  }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: '#000000aa', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: C.graphite2, border: `1px solid ${C.cyan}50`, width: '100%', maxWidth: 420, padding: 20 }}>
        <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 12 }}>{t('TRACK FOR')} {page.toUpperCase()}</p>
        <select value={choice} onChange={e => setChoice(e.target.value)}
          style={{ background: C.graphite, border: `1px solid ${C.steelDim}`, color: C.deck, fontSize: 13, padding: '7px 10px', width: '100%', outline: 'none', fontFamily: 'inherit' }}>
          <option value={BUNDLED_TRACK_CHOICE}>{t('PuzzleStow (bundled)')}</option>
          {tracks.map(r => <option key={r.id} value={r.id}>{r.title}</option>)}
        </select>
        {error && <p style={{ color: C.red, fontSize: 12, marginTop: 8 }}>{error}</p>}
        <div className="flex gap-2 justify-end" style={{ marginTop: 16 }}>
          <button onClick={onClose} style={{ color: C.steel, fontSize: 12, border: `1px solid ${C.steelDim}50`, padding: '6px 12px', background: 'transparent' }}>{t('Cancel')}</button>
          <button onClick={save} disabled={saving} style={{ color: C.graphite, background: C.cyan, fontSize: 12, fontWeight: 600, padding: '6px 12px', border: 'none', opacity: saving ? 0.6 : 1 }}>{saving ? '…' : t('Save')}</button>
        </div>
      </div>
    </div>
  )
}

/** VITE_* environment variables the app consumes; values are never rendered. */
const APP_ENV_VARS: { name: string; purpose: 'required' | 'optional' }[] = [
  { name: 'VITE_SUPABASE_URL', purpose: 'required' },
  { name: 'VITE_SUPABASE_PUBLISHABLE_KEY', purpose: 'required' },
  { name: 'VITE_GEO_URL', purpose: 'optional' },
]

/** AdminEnvSection — TO_DO item 29: show which env variables the app uses.
 *  Values live in .env.local (gitignored) and are documented in .env.example;
 *  they are inlined at build time and must NOT move into the database (the DB
 *  cannot keep secrets for a public bundle). Values are never displayed.
 */
function AdminEnvSection() {
  const { t } = useLang()
  const present = new Set(Object.keys(import.meta.env).filter(k => k.startsWith('VITE_')))
  return (
    <div style={{ border: `1px solid ${C.cyan}28`, background: C.graphite2 }} className="p-6 mb-6">
      <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 4 }}>{t('ENV VARIABLES')}</p>
      <p style={{ color: C.steelDim, fontSize: 12, marginBottom: 16 }}>
        {t('Stored in .env.local (gitignored), documented in .env.example, inlined by Vite at build time. Secrets must stay out of the database; admin-tunable runtime values belong to CONFIG VARIABLES above.')}
      </p>
      <div className="flex flex-col gap-2">
        {APP_ENV_VARS.map(v => (
          <div key={v.name} className="grid grid-cols-12 gap-2 items-center" style={{ borderBottom: `1px solid ${C.steelDim}20`, paddingBottom: 8 }}>
            <div className="col-span-6" style={{ color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13 }}>{v.name}</div>
            <div className="col-span-3" style={{ color: C.steelDim, fontSize: 12 }}>{v.purpose === 'required' ? t('required') : t('optional')}</div>
            <div className="col-span-3 text-right" style={{ color: present.has(v.name) ? C.green : C.red, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>
              {present.has(v.name) ? t('configured ✓') : t('NOT SET')}
            </div>
          </div>
        ))}
        {[...present].filter(k => !APP_ENV_VARS.some(v => v.name === k)).map(k => (
          <div key={k} className="grid grid-cols-12 gap-2 items-center" style={{ borderBottom: `1px solid ${C.steelDim}20`, paddingBottom: 8 }}>
            <div className="col-span-6" style={{ color: C.deck, fontFamily: "'JetBrains Mono',monospace", fontSize: 13 }}>{k}</div>
            <div className="col-span-3" style={{ color: C.steelDim, fontSize: 12 }}>{t('custom')}</div>
            <div className="col-span-3 text-right" style={{ color: C.green, fontFamily: "'JetBrains Mono',monospace", fontSize: 11 }}>{t('configured ✓')}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

interface NewsItemRow { id: string; message: string; is_active: boolean; sort_order: number }

function AdminNewsSection() {
  const { t } = useLang()
  const [rows, setRows] = useState<NewsItemRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [newMessage, setNewMessage] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)

  useEffect(() => {
    // Initial state is loading=true/error=null; fetchRows deps are [].
    supabase.from('news_items').select('id, message, is_active, sort_order').order('sort_order').then(({ data, error }) => {
      setLoading(false)
      if (error) { setError(error.message); return }
      setRows((data as NewsItemRow[]) ?? [])
    })
  }, [])

  const updateRow = (id: string, patch: Partial<NewsItemRow>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)))

  const save = async (id: string) => {
    const row = rows.find(r => r.id === id)
    if (!row) return
    setSavingId(id)
    const { error } = await supabase.from('news_items')
      .update({ message: row.message, is_active: row.is_active, sort_order: row.sort_order, updated_at: new Date().toISOString() })
      .eq('id', id)
    setSavingId(null)
    if (error) setError(error.message)
  }

  const remove = async (id: string) => {
    const { error } = await supabase.from('news_items').delete().eq('id', id)
    if (error) { setError(error.message); return }
    setRows(rs => rs.filter(r => r.id !== id))
  }

  const add = async () => {
    if (adding) return
    if (!newMessage.trim()) { setAddError(t('Message is required')); return }
    setAdding(true)
    setAddError(null)
    const { data, error } = await supabase.from('news_items')
      .insert({ message: newMessage.trim(), sort_order: rows.length })
      .select('id, message, is_active, sort_order').single()
    setAdding(false)
    if (error) { setAddError(error.message); return }
    setRows(rs => [...rs, data as NewsItemRow])
    setNewMessage('')
  }

  const inp: React.CSSProperties = { background: C.graphite, border: `1px solid ${C.steelDim}`, color: C.deck, fontSize: 13, padding: '7px 10px', width: '100%', outline: 'none', fontFamily: 'inherit' }

  return (
    <div style={{ border: `1px solid ${C.cyan}28`, background: C.graphite2 }} className="p-6">
      <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 4 }}>{t('NEWS LINE')}</p>
      <p style={{ color: C.steelDim, fontSize: 12, marginBottom: 16 }}>{t('Items for the news-line ticker. Shown live in the ticker bar under the nav on every page.')}</p>
      {loading ? <p style={{ color: C.steel, fontSize: 13 }}>{t('Loading…')}</p> : (
        <div className="flex flex-col gap-3 mb-4">
          {rows.map(row => (
            <div key={row.id} className="grid grid-cols-12 gap-2 items-center" style={{ borderBottom: `1px solid ${C.steelDim}20`, paddingBottom: 10 }}>
              <input className="col-span-7" style={inp} value={row.message} onChange={e => updateRow(row.id, { message: e.target.value })} placeholder="message" />
              <input className="col-span-1" type="number" style={inp} value={row.sort_order} onChange={e => updateRow(row.id, { sort_order: Number(e.target.value) })} />
              <div className="col-span-1 flex justify-center">
                <div onClick={() => updateRow(row.id, { is_active: !row.is_active })} style={{ width: 18, height: 18, border: `1.5px solid ${row.is_active ? C.cyan : C.steelDim}`, background: row.is_active ? C.cyan : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                  {row.is_active && <svg width={10} height={10} viewBox="0 0 10 10" fill="none" stroke={C.graphite} strokeWidth={2}><polyline points="1.5,5 4,7.5 8.5,2.5" /></svg>}
                </div>
              </div>
              <div className="col-span-3 flex gap-2 justify-end">
                <button onClick={() => save(row.id)} disabled={savingId === row.id} style={{ color: C.cyan, fontSize: 12, border: `1px solid ${C.cyan}50`, padding: '6px 10px', background: `${C.cyan}10`, cursor: 'pointer' }}>{savingId === row.id ? '…' : t('Save')}</button>
                <button onClick={() => remove(row.id)} style={{ color: C.red, fontSize: 12, border: `1px solid ${C.red}50`, padding: '6px 10px', background: 'transparent', cursor: 'pointer' }}>{t('Delete')}</button>
              </div>
            </div>
          ))}
          {rows.length === 0 && <p style={{ color: C.steelDim, fontSize: 13 }}>{t('No news items yet.')}</p>}
        </div>
      )}
      {error && <p style={{ color: C.red, fontSize: 12, marginBottom: 10 }}>{error}</p>}
      <div className="flex gap-2" style={{ borderTop: `1px solid ${C.steelDim}30`, paddingTop: 14 }}>
        <input style={{ ...inp, flex: 1 }} value={newMessage} onChange={e => setNewMessage(e.target.value)} placeholder={t('new news item message')} />
        <button onClick={add} disabled={adding} style={{ color: C.graphite, background: C.cyan, fontSize: 12, fontWeight: 600, padding: '7px 16px', border: 'none', cursor: adding ? 'default' : 'pointer', opacity: adding ? 0.6 : 1 }}>{adding ? '…' : t('Add')}</button>
      </div>
      {addError && <p style={{ color: C.red, fontSize: 12, marginTop: 8 }}>{addError}</p>}
    </div>
  )
}
