import { useState, useCallback, useEffect } from 'react'
import { useLang, I18nProvider } from './lib/I18nContext'
import { C } from './lib/palette'
import { type Page } from './lib/page'
import { SplashContext, useSplash } from './lib/splash'
import { isRecoveryLanding } from './lib/authCallback'
import { readStoredMusicOn, useSiteMusic, resolveMusicSrc, storeMusicOn } from './lib/useSiteMusic'
import { useMusicOverrides, useActiveNews } from './lib/siteContent'
import { awardNoviceBadge, hasNoviceBadge } from './lib/noviceBadge'
import { supabase } from './lib/supabaseClient'
import { useAppSession } from './lib/useAppSession'
import { AuthPage } from './pages/AuthPage'
import { FeedbackButton, LanguageGateModal, Nav, SplashOverlay } from './components/AppChrome'
import { NewsTicker, TICKER_HEIGHT } from './components/NewsTicker'
import { PageSwitch } from './components/PageSwitch'

// ── App ───────────────────────────────────────────────────────────────────────
export default function App() {
  const [busy, setBusy] = useState(0)
  const runWithSplash = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    setBusy(n => n + 1)
    try { return await task() } finally { setBusy(n => Math.max(0, n - 1)) }
  }, [])
  return (
    <I18nProvider>
      <SplashContext.Provider value={{ busy, runWithSplash }}>
        <AppShell />
      </SplashContext.Provider>
    </I18nProvider>
  )
}

/** Former App() body: site chrome, session/music state and page switching.
 *  Auth and profile effects live in useAppSession; page branches in PageSwitch. */
function AppShell() {
  const { lang, geoSuggestion, t } = useLang()
  const { busy, runWithSplash } = useSplash()
  const { booting, isRecoveryFlow, session, profile, setProfile, profileLoading, profileError, authNotice, setAuthNotice, retryProfile } = useAppSession(lang)
  const [page, setPage] = useState<Page>(() => (isRecoveryLanding() ? 'auth' : 'home'))
  // Remember the last non-profile page so Profile's Save/Cancel can return there.
  const [previousPage, setPreviousPage] = useState<Page>('home')
  const [profileNotice, setProfileNotice] = useState<string | null>(null)
  useEffect(() => { if (page !== 'profile') setPreviousPage(page) }, [page])
  const leaveProfile = useCallback((saved: boolean): void => {
    if (saved) setProfileNotice(t('Your changes have been saved.'))
    setPage(previousPage === 'profile' || previousPage === 'auth' ? 'home' : previousPage)
  }, [previousPage, t])
  // Music state is lifted from Nav so it survives page changes; the choice persists.
  const [musicOn, setMusicOn] = useState<boolean>(readStoredMusicOn)
  const { overrides: musicOverrides } = useMusicOverrides()
  useSiteMusic(resolveMusicSrc(page, musicOverrides), musicOn)
  const toggleMusic = useCallback((): void => setMusicOn(v => { storeMusicOn(!v); return !v }), [])
  const signOut = useCallback((): void => {
    void runWithSplash(() => supabase.auth.signOut()).finally(() => setPage('home'))
  }, [runWithSplash])
  const { items: newsItems } = useActiveNews()
  const userId = session?.user?.id
  const [badgeEarned, setBadgeEarned] = useState(false)
  useEffect(() => { setBadgeEarned(false) }, [userId])
  const noviceBadge = badgeEarned || profile?.novice_badge === true || hasNoviceBadge(userId)
  // Accounts that earned the badge before novice_badge existed (or whose write
  // failed) keep the local fallback and write it back once the profile loads.
  useEffect(() => {
    if (!userId || !profile || profile.novice_badge === true || !hasNoviceBadge(userId)) return
    void awardNoviceBadge(userId).then((persisted) => {
      if (persisted) setProfile((p) => (p ? { ...p, novice_badge: true } : p))
    })
  }, [userId, profile, setProfile])
  const onBadgeEarned = useCallback((): void => {
    setBadgeEarned(true)
    setProfile((p) => (p ? { ...p, novice_badge: true } : p))
  }, [setProfile])
  // No router: scroll must be reset when the state-driven page changes.
  useEffect(() => { window.scrollTo(0, 0) }, [page])

  if (page === 'auth') {
    return (
      <>
        <AuthPage onAuth={() => {}} setPage={setPage} recoveryMode={isRecoveryFlow} />
        <FeedbackButton />
        <SplashOverlay show={booting || busy > 0} />
      </>
    )
  }

  return (
    <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: newsItems.length > 0 ? TICKER_HEIGHT : 0 }}>
      <Nav page={page} setPage={setPage} isLoggedIn={!!session} isAdmin={profile?.role === 'Administrator'}
        onSignOut={signOut} musicOn={musicOn} onToggleMusic={toggleMusic} />
      <NewsTicker items={newsItems} />
      {authNotice && (
        <div style={{ background: `${C.cyan}18`, borderBottom: `1px solid ${C.cyan}40`, color: C.cyan, fontSize: 13, padding: '10px 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, position: 'relative' }}>
          <span>{authNotice}</span>
          <button onClick={() => setAuthNotice(null)} style={{ color: C.cyan, fontSize: 16, lineHeight: 1, position: 'absolute', right: 16 }} aria-label="Dismiss">×</button>
        </div>
      )}
      {profileNotice && (
        <div role="status" style={{ background: `${C.green}18`, borderBottom: `1px solid ${C.green}50`, color: C.green, fontSize: 13, padding: '10px 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, position: 'relative' }}>
          <span>{profileNotice}</span>
          <button onClick={() => setProfileNotice(null)} style={{ color: C.green, fontSize: 16, lineHeight: 1, position: 'absolute', right: 16 }} aria-label="Dismiss">×</button>
        </div>
      )}
      <PageSwitch page={page} session={session} profile={profile} profileLoading={profileLoading} profileError={profileError}
        noviceBadge={noviceBadge} setPage={setPage} onProfileUpdated={setProfile} onRetryProfile={retryProfile}
        onLeaveProfile={leaveProfile} onBadgeEarned={onBadgeEarned} />
      {geoSuggestion && <LanguageGateModal suggestion={geoSuggestion} />}
      <FeedbackButton />
      <SplashOverlay show={booting || busy > 0} />
    </div>
  )
}
