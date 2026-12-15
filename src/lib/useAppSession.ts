import { useCallback, useEffect, useState } from 'react'
import { type Session } from '@supabase/supabase-js'
import { getAuthRedirectType, isRecoveryLanding } from './authCallback'
import { type Lang, translate } from './i18n'
import { type PuzzleStowProfile, supabase } from './supabaseClient'

/**
 * Supabase session and the matching public.users profile (TO_DO 53, step 5).
 * Moved verbatim out of App.tsx: the PGRST116 retry chain and the recovery
 * redirect handling are live production behavior, not refactor material.
 */
export function useAppSession(lang: Lang) {
  const [booting, setBooting] = useState(true)
  // getAuthRedirectType() reads the URL hash live, and Supabase clears that hash
  // while parsing recovery tokens; capture it once or recovery flips back to false.
  const [isRecoveryFlow] = useState(isRecoveryLanding)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<PuzzleStowProfile | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [profileRefreshKey, setProfileRefreshKey] = useState(0)
  const [authNotice, setAuthNotice] = useState<string | null>(() => {
    const type = getAuthRedirectType()
    if (type === 'signup') return authNoticeText('signup', lang)
    if (type === 'email_change') return authNoticeText('email_change', lang)
    return null
  })

  // getSession() for the existing local token; onAuthStateChange for every
  // sign-in, sign-out and token refresh after that.
  useEffect(() => {
    supabase.auth.getSession()
      .then(({ data }) => setSession(data.session))
      .catch(() => setSession(null))
      .finally(() => setBooting(false))
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => setSession(newSession))
    return () => sub.subscription.unsubscribe()
  }, [])

  // public.users is 1:1 with the auth user. PGRST116 here has only appeared as a
  // transient client-side desync (token not attached yet / rotated in another
  // tab), so ask the auth server who the caller is before surfacing the error.
  useEffect(() => {
    if (!session) { setProfile(null); setProfileError(null); setProfileLoading(false); return }
    let cancelled = false
    setProfileLoading(true)
    setProfileError(null)
    const load = async (alreadyRetried: boolean) => {
      const { data, error } = await supabase.from('users').select('*').eq('id', session.user.id).single()
      if (cancelled) return
      if (error) {
        if (!alreadyRetried && error.code === 'PGRST116') {
          const getUser = supabase.auth.getUser
          if (typeof getUser === 'function') {
            const { data: who, error: whoError } = await getUser.call(supabase.auth)
            if (cancelled) return
            if (whoError || !who.user) {
              setProfileLoading(false)
              setProfileError(translate(lang, 'The server did not receive your sign-in token. A VPN or proxy browser extension is the usual reason — switch it off for this site and retry.'))
              return
            }
            if (who.user.id !== session.user.id) {
              const byServer = await supabase.from('users').select('*').eq('id', who.user.id).single()
              if (cancelled) return
              if (!byServer.error) {
                setProfileLoading(false)
                setProfile((byServer.data as PuzzleStowProfile) ?? null)
                return
              }
            }
            await load(true)
            return
          }
        }
        setProfileLoading(false)
        setProfileError(error.message)
        return
      }
      setProfileLoading(false)
      setProfile((data as PuzzleStowProfile) ?? null)
    }
    load(false)
    return () => { cancelled = true }
  }, [session, profileRefreshKey, lang])

  // Stable callback: PageSwitch is memoized, so a music/news change must not
  // invalidate its props and re-render the whole page tree (TO_DO 53, step 6).
  const retryProfile = useCallback(() => setProfileRefreshKey(k => k + 1), [])

  return {
    booting, isRecoveryFlow, session, profile, setProfile, profileLoading, profileError,
    authNotice, setAuthNotice, retryProfile,
  }
}

/** One-time Supabase email-confirmation banner (recovery gets its own screen). */
function authNoticeText(kind: 'signup' | 'email_change', lang: Lang): string {
  if (kind === 'signup') return translate(lang, 'Email confirmed — you are now signed in.')
  return translate(lang, 'Email address confirmed.')
}
