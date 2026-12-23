import { type Session } from '@supabase/supabase-js'
import { type PuzzleStowProfile, byteaHexToObjectUrl, resizeAvatarFile, blobToByteaHex, supabase } from '../lib/supabaseClient'
import { useLang } from '../lib/I18nContext'
import { useSplash } from '../lib/splash'
import { useState, useRef, useEffect } from 'react'
import { TIERS } from '../lib/tiers'
import { C } from '../lib/palette'
import { TelegramIcon } from '../components/SiteIcons'
import { TelegramAuth } from '../components/TelegramAuth'

// ── Profile Page ──────────────────────────────────────────────────────────────
/** Render the signed-in player profile and editing controls. */
export function ProfilePage({ session, profile, onProfileUpdated, profileLoading, profileError, onRetryProfile, onLeave }: { session: Session | null; profile: PuzzleStowProfile | null; onProfileUpdated: (p: PuzzleStowProfile) => void; profileLoading?: boolean; profileError?: string | null; onRetryProfile?: () => void; onLeave: (saved: boolean) => void }) {
  const { t } = useLang()
  const { runWithSplash } = useSplash()
  const [displayName, setDisplayName] = useState('')
  const [addr, setAddr] = useState('')
  const [birth, setBirth] = useState('')
  const [nickname, setNickname] = useState('')
  const [useNickname, setUseNickname] = useState(false)
  const [subscribedToNews, setSubscribedToNews] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  // Telegram link dialog — same widget as the auth page, but the Edge Function sees
  // the session token on invoke() and attaches telegram_id to this account instead
  // of issuing a second one.
  const [telegramOpen, setTelegramOpen] = useState(false)
  const avatarInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!profile) return
    setDisplayName(profile.name)
    setAddr(profile.addr ?? '')
    setBirth(profile.birth ?? '')
    setNickname(profile.nickname ?? '')
    setUseNickname(profile.use_nickname)
    setSubscribedToNews(profile.subscribed_to_news)
  }, [profile])

  // Avatar is stored as a bytea hex string (see supabaseClient.ts) -- rebuild a
  // displayable object URL whenever it changes, and revoke the previous one so we
  // don't leak blob: URLs as the user swaps avatars across a session.
  useEffect(() => {
    if (!profile?.avatar) { setAvatarUrl(null); return }
    const url = byteaHexToObjectUrl(profile.avatar, profile.avatar_content_type || 'image/jpeg')
    setAvatarUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [profile?.avatar, profile?.avatar_content_type])

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !session) return
    setAvatarUploading(true)
    setAvatarError(null)
    try {
      const { blob, contentType } = await resizeAvatarFile(file)
      const hex = await blobToByteaHex(blob)
      const { data, error } = await supabase.from('users')
        .update({ avatar: hex, avatar_content_type: contentType })
        .eq('id', session.user.id)
        .select()
        .single()
      if (error) throw new Error(error.message)
      if (data) onProfileUpdated(data as PuzzleStowProfile)
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : t('Could not update avatar'))
    } finally {
      setAvatarUploading(false)
    }
  }

  const shownAs = useNickname ? nickname : displayName

  // Only the fields saved by Save Changes count as unsaved edits. The avatar is
  // written to the DB immediately on upload, so it never blocks leaving the page.
  // Compare the trimmed nickname because Save Changes trims it too.
  const hasUnsavedChanges = !!profile && (
    displayName !== profile.name ||
    addr !== (profile.addr ?? '') ||
    birth !== (profile.birth ?? '') ||
    (nickname.trim() || null) !== (profile.nickname ?? null) ||
    useNickname !== profile.use_nickname ||
    subscribedToNews !== profile.subscribed_to_news
  )

  // Real qualification tier from the DB, not the old hardcoded "MidLod" placeholder --
  // falls back to UnderLodar (TIERS[0], also the DB column's own default) while the
  // profile is still loading or has no recognized value.
  const qualTier = TIERS.find(t => t.name === profile?.game_qualification) ?? TIERS[0]

  const handleSave = async () => {
    if (!session || saving) return
    if (!addr.trim()) { setSaveError(t('Address is required')); return }
    setSaving(true)
    setSaveError(null)
    const { data, error } = await runWithSplash(async () => await supabase.from('users')
      .update({ name: displayName, addr: addr.trim() || null, birth: birth || null, nickname: nickname.trim() || null, use_nickname: useNickname, subscribed_to_news: subscribedToNews })
      .eq('id', session.user.id)
      .select()
      .single())
    setSaving(false)
    if (error) { setSaveError(error.message); return }
    if (data) onProfileUpdated(data as PuzzleStowProfile)
    onLeave(true)
  }

  const handleCancel = () => {
    if (!profile || saving) return
    if (!hasUnsavedChanges) { onLeave(false); return }
    setConfirmLeave(true)
  }

  const inp: React.CSSProperties = { background: C.graphite, border: `1px solid ${C.steelDim}`, color: C.deck, fontSize: 14, padding: '10px 12px', width: '100%', outline: 'none', fontFamily: 'inherit', transition: 'border-color 0.15s' }

  // Show a real loading / error state instead of silently rendering the form with blank
  // fields while the public.users row is still being fetched (or failed to fetch) --
  // that ambiguity is exactly what previously read as "the Profile page is just empty".
  if (profileLoading) {
    return (
      <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }} className="flex items-center justify-center">
        <p style={{ color: C.steel, fontSize: 14 }}>{t('Loading your profile…')}</p>
      </div>
    )
  }
  if (profileError) {
    return (
      <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }} className="flex flex-col items-center justify-center px-4 gap-4">
        <p style={{ color: C.red, fontSize: 14, textAlign: 'center' }}>{t("Couldn't load your profile: {err}", { err: profileError ?? '' })}</p>
        <button onClick={onRetryProfile} style={{ border: `1px solid ${C.cyan}50`, color: C.cyan, background: `${C.cyan}10`, fontSize: 13, fontWeight: 500, padding: '8px 20px', cursor: 'pointer' }}>{t('Retry')}</button>
      </div>
    )
  }

  return (
    <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }}>
      <div className="max-w-2xl mx-auto px-4 md:px-6 py-14">
        <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.14em' }} className="mb-3">PROFILE</p>
        <h1 style={{ color: C.deck }} className="text-3xl font-bold mb-10">{t('Account Settings')}</h1>
        <div style={{ border: `1px solid ${C.cyan}28`, background: C.graphite2 }} className="p-8 mb-5">
          <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 18 }}>{t('IDENTITY')}</p>
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-5">
              <div style={{ width: 72, height: 72, borderRadius: '50%', overflow: 'hidden', background: C.graphite, border: `1px solid ${C.steelDim}`, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {avatarUrl
                  ? <img src={avatarUrl} alt="Avatar" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <svg width={48} height={48} viewBox="0 0 48 48" fill="none" role="img" aria-label={t('Avatar')}>
                      <circle cx={24} cy={17} r={8} fill={C.steelDim} />
                      <path d="M8 44c0-9.5 7-15 16-15s16 5.5 16 15" fill={C.steelDim} />
                    </svg>}
              </div>
              <div>
                <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarChange} style={{ display: 'none' }} />
                <button type="button" onClick={() => avatarInputRef.current?.click()} disabled={avatarUploading}
                  style={{ border: `1px solid ${C.cyan}50`, color: C.cyan, background: `${C.cyan}10`, fontSize: 12, fontWeight: 500, padding: '7px 16px', cursor: avatarUploading ? 'default' : 'pointer', opacity: avatarUploading ? 0.6 : 1 }}>
                  {avatarUploading ? t('Uploading…') : t('Change avatar')}
                </button>
                {avatarError && <p style={{ color: C.red, fontSize: 12, marginTop: 6 }}>{avatarError}</p>}
              </div>
            </div>
            <div>
              <label style={{ color: C.steel, fontSize: 12, fontFamily: "'JetBrains Mono',monospace", display: 'block', marginBottom: 6 }}>{t('DISPLAY NAME')}</label>
              <input value={displayName} onChange={e => setDisplayName(e.target.value)} style={inp}
                onFocus={e => (e.currentTarget.style.borderColor = C.cyan)} onBlur={e => (e.currentTarget.style.borderColor = C.steelDim)} />
            </div>
            <div>
              <label style={{ color: C.steel, fontSize: 12, fontFamily: "'JetBrains Mono',monospace", display: 'block', marginBottom: 6 }}>{t('ADDRESS')}</label>
              <input value={addr} onChange={e => setAddr(e.target.value)} style={inp}
                onFocus={e => (e.currentTarget.style.borderColor = C.cyan)} onBlur={e => (e.currentTarget.style.borderColor = C.steelDim)} />
            </div>
            <div>
              <label style={{ color: C.steel, fontSize: 12, fontFamily: "'JetBrains Mono',monospace", display: 'block', marginBottom: 6 }}>{t('BIRTH DATE')}</label>
              <input type="date" value={birth} onChange={e => setBirth(e.target.value)} style={inp}
                onFocus={e => (e.currentTarget.style.borderColor = C.cyan)} onBlur={e => (e.currentTarget.style.borderColor = C.steelDim)} />
            </div>
            <div>
              <label style={{ color: C.steel, fontSize: 12, fontFamily: "'JetBrains Mono',monospace", display: 'block', marginBottom: 6 }}>{t('NICKNAME')}</label>
              <input value={nickname} onChange={e => setNickname(e.target.value)} style={{ ...inp, fontFamily: "'JetBrains Mono',monospace" }}
                onFocus={e => (e.currentTarget.style.borderColor = C.cyan)} onBlur={e => (e.currentTarget.style.borderColor = C.steelDim)} />
            </div>
            <div style={{ border: `1px solid ${useNickname ? C.cyan + '50' : C.steelDim + '40'}`, background: useNickname ? `${C.cyan}10` : 'transparent', padding: '14px 16px', transition: 'all 0.2s' }}>
              <label className="flex items-start gap-4 cursor-pointer">
                <div onClick={() => setUseNickname(!useNickname)}
                  style={{ width: 18, height: 18, border: `1.5px solid ${useNickname ? C.cyan : C.steelDim}`, background: useNickname ? C.cyan : 'transparent', flexShrink: 0, marginTop: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.15s' }}>
                  {useNickname && <svg width={10} height={10} viewBox="0 0 10 10" fill="none" stroke={C.graphite} strokeWidth={2}><polyline points="1.5,5 4,7.5 8.5,2.5" /></svg>}
                </div>
                <div>
                  <p style={{ color: C.deck, fontSize: 14, fontWeight: 500 }}>{t('Use nickname')}</p>
                  <p style={{ color: C.steelDim, fontSize: 12, lineHeight: 1.5, marginTop: 4 }}>{t('When checked, your nickname replaces your display name on PuzzleStow leaderboards, match history, profile cards, and Lodar Path badges.')}</p>
                </div>
              </label>
            </div>
            <div style={{ background: C.graphite, border: `1px solid ${C.steelDim}30`, padding: '12px 16px' }}>
              <p style={{ color: C.steelDim, fontSize: 11, fontFamily: "'JetBrains Mono',monospace", marginBottom: 6 }}>{t('SHOWN AS IN PUZZLESTOW')}</p>
              <span style={{ color: C.deck, fontSize: 16, fontWeight: 600, fontFamily: useNickname ? "'JetBrains Mono',monospace" : 'inherit' }}>{shownAs}</span>
            </div>
            <div style={{ background: `${C.blue}15`, border: `1px solid ${C.blue}40`, padding: '12px 16px' }}>
              <p style={{ color: C.blue, fontSize: 11, fontFamily: "'JetBrains Mono',monospace", marginBottom: 5, letterSpacing: '0.08em' }}>{t('PAIRSEC SCOPE NOTE')}</p>
              <p style={{ color: C.steelDim, fontSize: 12, lineHeight: 1.6 }}>{t("This nickname toggle applies to PuzzleStow display only. It does not affect how your identity is shown for PairSec service bookings — PairSec's trust model relies on transparent identity for in-person services.")}</p>
            </div>
            <div style={{ borderTop: `1px solid ${C.steelDim}30`, paddingTop: 18 }}>
              <label className="flex items-start gap-4 cursor-pointer">
                <div onClick={() => setSubscribedToNews(!subscribedToNews)}
                  style={{ width: 18, height: 18, border: `1.5px solid ${subscribedToNews ? C.cyan : C.steelDim}`, background: subscribedToNews ? C.cyan : 'transparent', flexShrink: 0, marginTop: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.15s' }}>
                  {subscribedToNews && <svg width={10} height={10} viewBox="0 0 10 10" fill="none" stroke={C.graphite} strokeWidth={2}><polyline points="1.5,5 4,7.5 8.5,2.5" /></svg>}
                </div>
                <div>
                  <p style={{ color: C.deck, fontSize: 14, fontWeight: 500 }}>{t('Send me news and updates')}</p>
                  <p style={{ color: C.steelDim, fontSize: 12, lineHeight: 1.5, marginTop: 4 }}>{t('Same subscription set at Sign Up — toggle it on or off any time, then Save Changes.')}</p>
                </div>
              </label>
            </div>
          </div>
          {saveError && <p style={{ color: C.red, fontSize: 12, marginTop: -6, marginBottom: 12 }}>{saveError}</p>}
          <div className="flex gap-3 mt-8">
            <button onClick={handleSave} disabled={saving} style={{ background: C.cyan, color: C.graphite, fontWeight: 600, fontSize: 13, padding: '10px 24px', opacity: saving ? 0.6 : 1, cursor: saving ? 'default' : 'pointer' }} className="hover:brightness-110 transition-all">{saving ? t('Saving…') : t('Save Changes')}</button>
            <button onClick={handleCancel} disabled={saving} style={{ color: C.steel, border: `1px solid ${C.steelDim}`, fontSize: 13, padding: '10px 24px' }} className="hover:text-deck transition-colors">{t('Cancel')}</button>
          </div>
        </div>
        {/* Read-only mirror of every readable column on public.users. Values come
            from the loaded row and the auth session only — nothing is invented. */}
        {profile && (
          <div style={{ border: `1px solid ${C.cyan}18`, background: C.graphite2 }} className="p-6 mb-5">
            <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 14 }}>{t('PROFILE INFORMATION')}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3">
              {([
                [t('FIRST NAME'), profile.name.split(' ')[0] || ''],
                [t('LAST NAME'), profile.name.split(' ').slice(1).join(' ')],
                [t('EMAIL'), session?.user.email ?? ''],
                [t('NICKNAME'), profile.nickname ?? ''],
                [t('USE NICKNAME'), profile.use_nickname ? t('YES') : t('NO')],
                [t('ADDRESS'), profile.addr ?? ''],
                [t('LONGITUDE'), profile.longitude == null ? '' : String(profile.longitude)],
                [t('LATITUDE'), profile.latitude == null ? '' : String(profile.latitude)],
                [t('BIRTH DATE'), profile.birth ?? ''],
                [t('QUALIFICATION'), profile.game_qualification],
                [t('ROLE'), profile.role],
                [t('TELEGRAM ID'), profile.telegram_id == null ? '' : String(profile.telegram_id)],
                [t('NEWS SUBSCRIPTION'), profile.subscribed_to_news ? t('YES') : t('NO')],
                [t('NOVICE BADGE'), profile.novice_badge ? t('YES') : t('NO')],
                [t('TERMS AGREED'), profile.agreed_to_terms_at ? profile.agreed_to_terms_at.slice(0, 10) : ''],
                [t('MEMBER SINCE'), profile.created_at ? profile.created_at.slice(0, 10) : ''],
                [t('ACCOUNT ID'), profile.id],
              ] as [string, string][]).map(([label, value]) => (
                <div key={label} style={{ borderBottom: `1px solid ${C.steelDim}25`, paddingBottom: 7 }}>
                  <p style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, letterSpacing: '0.06em' }}>{label}</p>
                  <p style={{ color: C.deck, fontSize: 13, marginTop: 3, wordBreak: 'break-word' }}>{value || t('NOT SET')}</p>
                </div>
              ))}
            </div>
          </div>
        )}
        <div style={{ border: `1px solid ${C.cyan}18`, background: C.graphite2 }} className="p-6 mb-5">
          <p style={{ color: C.cyan, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 10 }}>{t('TELEGRAM')}</p>
          {profile?.telegram_id == null ? (
            <>
              <p style={{ color: C.steelDim, fontSize: 12, lineHeight: 1.6, marginBottom: 12 }}>{t('Link your Telegram account so the bot and the site share one player.')}</p>
              <button onClick={() => setTelegramOpen(true)} style={{ border: `1px solid ${C.cyan}50`, color: C.cyan, background: `${C.cyan}10`, fontSize: 13, fontWeight: 500, padding: '9px 18px', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <TelegramIcon size={14} />
                {t('Link Telegram')}
              </button>
            </>
          ) : (
            <p style={{ color: C.deck, fontSize: 13 }}>{t('Linked to Telegram ID {id}.', { id: String(profile.telegram_id) })}</p>
          )}
        </div>
        {telegramOpen && (
          <TelegramAuth mode="link" onClose={() => setTelegramOpen(false)} onLinked={() => onRetryProfile?.()} />
        )}
        <div style={{ border: `1px solid ${C.cyan}18`, background: C.graphite2 }} className="p-6">
          <p style={{ color: C.steelDim, fontFamily: "'JetBrains Mono',monospace", fontSize: 11, letterSpacing: '0.1em', marginBottom: 14 }}>{t('QUALIFICATION')}</p>
          <div className="flex items-center gap-5">
            <div style={{ background: qualTier.color, width: 44, height: 44 }} className="flex items-center justify-center">
              <span style={{ color: C.graphite, fontFamily: "'JetBrains Mono',monospace", fontSize: 14, fontWeight: 700 }}>{qualTier.abbr}</span>
            </div>
            <div>
              <p style={{ color: qualTier.color, fontWeight: 600, fontSize: 16 }}>{qualTier.name}</p>
              <p style={{ color: C.steelDim, fontSize: 13 }}>{t('Tier {n} of {m}', { n: qualTier.id, m: TIERS.length })}</p>
            </div>
          </div>
        </div>
      </div>
      {confirmLeave && (
        <div role="dialog" aria-modal="true" aria-label={t('UNSAVED CHANGES')}
          style={{ position: 'fixed', inset: 0, background: `${C.graphite}cc`, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div style={{ background: C.graphite2, border: `1px solid ${C.red}70`, padding: '28px 32px', maxWidth: 420, textAlign: 'center', boxShadow: `0 8px 32px ${C.graphite}c0` }}>
            <p style={{ color: C.red, fontFamily: "'JetBrains Mono',monospace", fontSize: 10, letterSpacing: '0.14em', marginBottom: 12 }}>{t('UNSAVED CHANGES')}</p>
            <p style={{ color: C.deck, fontSize: 15, lineHeight: 1.6, marginBottom: 20 }}>{t('You have unsaved changes. If you leave now, they will be lost.')}</p>
            <div className="flex gap-3 justify-center">
              <button onClick={() => setConfirmLeave(false)}
                style={{ background: C.cyan, color: C.graphite, fontWeight: 600, fontSize: 13, padding: '10px 20px', border: 'none', cursor: 'pointer' }}>
                {t('Stay on page')}
              </button>
              <button onClick={() => { setConfirmLeave(false); onLeave(false) }}
                style={{ color: C.steel, border: `1px solid ${C.steelDim}60`, background: 'transparent', fontSize: 13, padding: '10px 20px', cursor: 'pointer' }}>
                {t('Discard changes')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
