import { useState, useEffect } from 'react'
import { C } from '../lib/palette'
import { type Page } from '../lib/page'
import { useLang } from '../lib/I18nContext'
import { useSplash } from '../lib/splash'
import { readAuthCallbackParams, AUTH_EMAIL_ORIGIN } from '../lib/authCallback'
import { supabase } from '../lib/supabaseClient'
import { TelegramAuth } from '../components/TelegramAuth'
import { GridIcon, TelegramIcon } from '../components/SiteIcons'

// Password field with a Show/Hide toggle. QA, 2026-12-06: every password input in
// the app and the mobile client must let the player see what was typed.
function PasswordField({ value, onChange, placeholder, style, showLabel, hideLabel }: {
  value: string; onChange: (v: string) => void; placeholder?: string; style?: React.CSSProperties;
  showLabel: string; hideLabel: string;
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div style={{ position: 'relative' }}>
      <input type={visible ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder} style={{ ...style, paddingRight: 70 }} />
      <button type="button" onClick={() => setVisible(v => !v)}
        style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', color: C.cyan, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
        {visible ? hideLabel : showLabel}
      </button>
    </div>
  )
}

/** Compact checkbox used by the registration form. Pure; no local state. */
function Checkbox({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <div onClick={onChange} style={{ width: 18, height: 18, border: `1.5px solid ${checked ? C.cyan : C.steelDim}`, background: checked ? C.cyan : C.graphite, flexShrink: 0, marginTop: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.15s' }}>
      {checked && <svg width={10} height={10} viewBox="0 0 10 10" fill="none" stroke={C.graphite} strokeWidth={2.5}><polyline points="1.5,5 4,7.5 8.5,2.5" /></svg>}
    </div>
  )
}

// ── Auth Page — Light Deck bg, flip card ──────────────────────────────────────
/** Render sign-in, registration, and password recovery. */
export function AuthPage({ onAuth, setPage, recoveryMode }: { onAuth: () => void; setPage: (p: Page) => void; recoveryMode?: boolean }) {
  const { t } = useLang()
  const { runWithSplash } = useSplash()
  const [isSignUp, setIsSignUp] = useState(false)
  const [form, setForm] = useState({ firstName: '', lastName: '', addr: '', birth: '', nickname: '', useNickname: false, email: '', password: '', confirm: '', agree: false, sendNews: false })
  const [signIn, setSignIn] = useState({ email: '', password: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitted, setSubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  // Telegram dialog: the Login Widget has to be rendered in-page (it calls a global
  // callback), so the button opens a modal instead of navigating anywhere.
  const [telegramOpen, setTelegramOpen] = useState(false)

  // "Forgot password?" -- request half of the flow (send the reset email).
  const [showForgot, setShowForgot] = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotSubmitting, setForgotSubmitting] = useState(false)
  const [forgotSent, setForgotSent] = useState(false)
  const [forgotError, setForgotError] = useState('')

  // Recovery mode -- the OTHER half: rendered instead of the normal sign-in/up form when
  // the app was loaded from the password-reset email link (App() detects this via the
  // URL's `type=recovery` and passes recoveryMode=true; Supabase has already exchanged
  // the link for a temporary session by this point, so this just needs a new password).
  const [newPassword, setNewPassword] = useState('')
  const [newPasswordConfirm, setNewPasswordConfirm] = useState('')
  const [recoverySubmitting, setRecoverySubmitting] = useState(false)
  const [recoveryError, setRecoveryError] = useState('')
  const [recoveryDone, setRecoveryDone] = useState(false)
  const [recoveryReady, setRecoveryReady] = useState(false)
  const [recoveryExpired, setRecoveryExpired] = useState(false)

  // Wait for Supabase to actually finish establishing the session from the recovery
  // link before letting the form submit. The callback parameters are read synchronously
  // first -- supabase-js's detectSessionInUrl clears the hash as soon as it parses it --
  // and the exchange is performed explicitly here so that a rejected link reports the
  // real Supabase reason instead of silently timing out into "Link expired".
  useEffect(() => {
    if (!recoveryMode) return
    let cancelled = false
    const callback = readAuthCallbackParams()
    // A link that was already used or has expired comes back as `#error=access_denied
    // &error_code=otp_expired&error_description=…` with no `type` param at all, so this
    // is the only place that can tell the visitor what actually happened.
    if (callback.errorCode || callback.errorDescription) {
      setRecoveryError(callback.errorDescription ?? String(callback.errorCode))
      setRecoveryExpired(true)
      return
    }
    void (async () => {
      if (callback.code) {
        const { data, error } = await supabase.auth.exchangeCodeForSession(callback.code)
        if (cancelled) return
        if (error) { setRecoveryError(error.message); setRecoveryExpired(true); return }
        if (data.session) setRecoveryReady(true)
      } else if (callback.accessToken && callback.refreshToken) {
        const { data, error } = await supabase.auth.setSession({
          access_token: callback.accessToken,
          refresh_token: callback.refreshToken,
        })
        if (cancelled) return
        if (error) { setRecoveryError(error.message); setRecoveryExpired(true); return }
        if (data.session) setRecoveryReady(true)
      }
      const { data } = await supabase.auth.getSession()
      if (!cancelled && data.session) setRecoveryReady(true)
    })()
    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (cancelled) return
      if (newSession && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN')) setRecoveryReady(true)
    })
    const timeout = window.setTimeout(() => { if (!cancelled) setRecoveryExpired(true) }, 10000)
    return () => { cancelled = true; sub.subscription.unsubscribe(); window.clearTimeout(timeout) }
  }, [recoveryMode])

  const upd = (k: string, v: string | boolean) => setForm(f => ({ ...f, [k]: v }))
  const updSignIn = (k: 'email' | 'password', v: string) => setSignIn(s => ({ ...s, [k]: v }))

  const handleForgotSubmit = async () => {
    if (forgotSubmitting) return
    if (!forgotEmail.includes('@')) { setForgotError(t('Enter a valid email address')); return }
    setForgotSubmitting(true)
    setForgotError('')
    const { error } = await runWithSplash(() => supabase.auth.resetPasswordForEmail(forgotEmail, { redirectTo: AUTH_EMAIL_ORIGIN }))
    setForgotSubmitting(false)
    if (error) { setForgotError(error.message); return }
    setForgotSent(true)
  }

  const handleRecoverySubmit = async () => {
    if (recoverySubmitting) return
    if (newPassword.length < 8) { setRecoveryError(t('Minimum 8 characters')); return }
    if (newPassword !== newPasswordConfirm) { setRecoveryError(t('Passwords do not match')); return }
    setRecoverySubmitting(true)
    setRecoveryError('')
    const { error } = await runWithSplash(() => supabase.auth.updateUser({ password: newPassword }))
    setRecoverySubmitting(false)
    if (error) { setRecoveryError(error.message); return }
    setRecoveryDone(true)
  }

  const validateSignUp = () => {
    const e: Record<string, string> = {}
    if (!form.firstName.trim()) e.firstName = t('Required')
    if (!form.lastName.trim()) e.lastName = t('Required')
    if (!form.addr.trim()) e.addr = t('Required')
    if (!form.email.includes('@')) e.email = t('Enter a valid email address')
    if (form.password.length < 8) e.password = t('Minimum 8 characters')
    if (form.password !== form.confirm) e.confirm = t('Passwords do not match')
    if (!form.agree) e.agree = t('You must agree to the rules to continue')
    return e
  }

  const validateSignIn = () => {
    const e: Record<string, string> = {}
    if (!signIn.email.includes('@')) e.signInEmail = t('Enter a valid email address')
    if (!signIn.password) e.signInPassword = t('Required')
    return e
  }

  // Registration flow per PuzzleStow_MVP_Site_Spec_Addendum_Registration.docx §5 --
  // signUp() metadata is read server-side by the public.handle_new_user() trigger
  // (supabase/migrations/20260908101531_create_users_table.sql,
  // 20260908102500_add_nickname_to_users.sql) to create the public.users row.
  const handleSubmit = async () => {
    if (submitting) return
    if (isSignUp) {
      const e = validateSignUp()
      setErrors(e)
      if (Object.keys(e).length > 0) return
      setSubmitting(true)
      const { error } = await runWithSplash(() => supabase.auth.signUp({
        email: form.email,
        password: form.password,
        options: {
          // Without this, Supabase falls back to the Auth project's configured Site URL
          // for the confirmation email's link -- still the non-canonical puzzlestow.com,
          // which 301s to www and breaks PKCE verifier lookup. AUTH_EMAIL_ORIGIN picks
          // the canonical production host while keeping local dev self-correcting.
          emailRedirectTo: AUTH_EMAIL_ORIGIN,
          data: {
            name: `${form.firstName.trim()} ${form.lastName.trim()}`.trim(),
            addr: form.addr.trim(),
            birth: form.birth || null,
            nickname: form.nickname.trim() || null,
            use_nickname: form.useNickname,
            subscribed_to_news: form.sendNews,
            agreed_to_terms_at: new Date().toISOString(),
          },
        },
      }))
      setSubmitting(false)
      if (error) {
        setErrors({ email: /already/i.test(error.message) ? t('This email is already used') : error.message })
        return
      }
      setSubmitted(true)
    } else {
      const e = validateSignIn()
      setErrors(e)
      if (Object.keys(e).length > 0) return
      setSubmitting(true)
      const { error } = await runWithSplash(() => supabase.auth.signInWithPassword({ email: signIn.email, password: signIn.password }))
      setSubmitting(false)
      if (error) {
        setErrors({ signInPassword: t('Incorrect email or password') })
        return
      }
      onAuth()
      setPage('home')
    }
  }

  if (recoveryMode) {
    if (recoveryDone) {
      return (
        <div style={{ background: C.graphite, minHeight: '100vh' }} className="flex items-center justify-center px-4">
          <div style={{ background: C.graphite2, border: `1px solid ${C.cyan}28`, padding: 48, maxWidth: 420, width: '100%', textAlign: 'center' }}>
            <div style={{ background: C.cyan, width: 48, height: 48, margin: '0 auto 20px' }} className="flex items-center justify-center">
              <svg width={24} height={24} fill="none" stroke={C.graphite} strokeWidth={2.5}><polyline points="4,12 10,18 20,6" /></svg>
            </div>
            <h2 style={{ color: C.deck, fontSize: 22, fontWeight: 700, marginBottom: 12 }}>{t('Password updated')}</h2>
            <p style={{ color: C.steel, fontSize: 14, lineHeight: 1.7, marginBottom: 28 }}>
              {t("Your new password is set. You're already signed in with it.")}
            </p>
            <button onClick={() => setPage('home')} style={{ background: C.blue, color: C.deck, fontSize: 14, fontWeight: 600, padding: '12px 24px', border: 'none', cursor: 'pointer' }}>{t('Continue')}</button>
          </div>
        </div>
      )
    }
    if (!recoveryReady) {
      return (
        <div style={{ background: C.graphite, minHeight: '100vh' }} className="flex items-center justify-center px-4">
          <div style={{ background: C.graphite2, border: `1px solid ${C.cyan}28`, padding: 40, maxWidth: 420, width: '100%', textAlign: 'center' }}>
            {recoveryExpired ? (
              <>
                <h2 style={{ color: C.deck, fontSize: 22, fontWeight: 700, marginBottom: 12 }}>{t('Link expired')}</h2>
                <p style={{ color: C.steel, fontSize: 14, lineHeight: 1.7, marginBottom: 12 }}>
                  {t('This password reset link has expired or was already used. Request a new one from the sign-in page.')}
                </p>
                {recoveryError && (
                  <p style={{ color: C.red, fontSize: 12, lineHeight: 1.6, marginBottom: 16, wordBreak: 'break-word' }}>{recoveryError}</p>
                )}
                <button onClick={() => { window.location.href = window.location.origin }}
                  style={{ background: C.blue, color: C.deck, fontSize: 14, fontWeight: 600, padding: '12px 24px', border: 'none', cursor: 'pointer' }}>{t('Back to sign in')}</button>
              </>
            ) : (
              <>
                <h2 style={{ color: C.deck, fontSize: 22, fontWeight: 700, marginBottom: 12 }}>{t('Preparing password reset…')}</h2>
                <p style={{ color: C.steel, fontSize: 14, lineHeight: 1.7 }}>{t('Verifying your reset link, one moment…')}</p>
              </>
            )}
          </div>
        </div>
      )
    }
    return (
      <div style={{ background: C.graphite, minHeight: '100vh' }} className="flex items-center justify-center px-4">
        <div style={{ background: C.graphite2, border: `1px solid ${C.cyan}28`, padding: 40, maxWidth: 420, width: '100%' }}>
          <h2 style={{ color: C.deck, fontSize: 22, fontWeight: 700, marginBottom: 8 }}>{t('Set a new password')}</h2>
          <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6, marginBottom: 24 }}>{t('Choose a new password for your account.')}</p>
          <div className="flex flex-col gap-4">
            <div>
              <label style={{ color: C.steel, fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 5 }}>{t('New password')}</label>
              <PasswordField value={newPassword} onChange={setNewPassword} placeholder="••••••••"
                showLabel={t('Show')} hideLabel={t('Hide')}
                style={{ border: `1px solid ${C.steelDim}`, color: C.deck, fontSize: 14, padding: '10px 12px', width: '100%', outline: 'none', fontFamily: 'Inter, sans-serif', background: C.graphite }} />
            </div>
            <div>
              <label style={{ color: C.steel, fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 5 }}>{t('Confirm new password')}</label>
              <PasswordField value={newPasswordConfirm} onChange={setNewPasswordConfirm} placeholder="••••••••"
                showLabel={t('Show')} hideLabel={t('Hide')}
                style={{ border: `1px solid ${C.steelDim}`, color: C.deck, fontSize: 14, padding: '10px 12px', width: '100%', outline: 'none', fontFamily: 'Inter, sans-serif', background: C.graphite }} />
            </div>
            {recoveryError && <p style={{ color: C.red, fontSize: 12 }}>{recoveryError}</p>}
            <button onClick={handleRecoverySubmit} disabled={recoverySubmitting}
              style={{ background: C.blue, color: C.deck, fontSize: 14, fontWeight: 600, padding: '12px 0', width: '100%', border: 'none', cursor: recoverySubmitting ? 'default' : 'pointer', opacity: recoverySubmitting ? 0.6 : 1 }}>
              {recoverySubmitting ? t('Saving…') : t('Save new password')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (showForgot) {
    if (forgotSent) {
      return (
        <div style={{ background: C.graphite, minHeight: '100vh' }} className="flex items-center justify-center px-4">
          <div style={{ background: C.graphite2, border: `1px solid ${C.cyan}28`, padding: 48, maxWidth: 420, width: '100%', textAlign: 'center' }}>
            <div style={{ background: C.cyan, width: 48, height: 48, margin: '0 auto 20px' }} className="flex items-center justify-center">
              <svg width={24} height={24} fill="none" stroke={C.graphite} strokeWidth={2.5}><polyline points="4,12 10,18 20,6" /></svg>
            </div>
            <h2 style={{ color: C.deck, fontSize: 22, fontWeight: 700, marginBottom: 12 }}>{t('Check your email')}</h2>
            <p style={{ color: C.steel, fontSize: 14, lineHeight: 1.7, marginBottom: 28 }}>
              {t('We sent a password reset link to {email}. Follow it to choose a new password.', { email: forgotEmail })}
            </p>
            <button onClick={() => setShowForgot(false)} style={{ color: C.cyan, fontSize: 13 }}>{t('Back to sign in')}</button>
          </div>
        </div>
      )
    }
    return (
      <div style={{ background: C.graphite, minHeight: '100vh' }} className="flex items-center justify-center px-4">
        <div style={{ background: C.graphite2, border: `1px solid ${C.cyan}28`, padding: 40, maxWidth: 420, width: '100%' }}>
          <h2 style={{ color: C.deck, fontSize: 22, fontWeight: 700, marginBottom: 8 }}>{t('Reset your password')}</h2>
          <p style={{ color: C.steel, fontSize: 13, lineHeight: 1.6, marginBottom: 24 }}>{t("Enter your email and we'll send you a reset link.")}</p>
          <div className="flex flex-col gap-4">
            <div>
              <label style={{ color: C.steel, fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 5 }}>{t('Email')}</label>
              <input type="email" value={forgotEmail} onChange={e => setForgotEmail(e.target.value)} placeholder="you@example.com"
                style={{ border: `1px solid ${C.steelDim}`, color: C.deck, fontSize: 14, padding: '10px 12px', width: '100%', outline: 'none', fontFamily: 'Inter, sans-serif', background: C.graphite }} />
            </div>
            {forgotError && <p style={{ color: C.red, fontSize: 12 }}>{forgotError}</p>}
            <button onClick={handleForgotSubmit} disabled={forgotSubmitting}
              style={{ background: C.blue, color: C.deck, fontSize: 14, fontWeight: 600, padding: '12px 0', width: '100%', border: 'none', cursor: forgotSubmitting ? 'default' : 'pointer', opacity: forgotSubmitting ? 0.6 : 1 }}>
              {forgotSubmitting ? t('Sending…') : t('Send reset link')}
            </button>
            <button onClick={() => setShowForgot(false)} style={{ color: C.steelDim, fontSize: 13 }}>{t('Back to sign in')}</button>
          </div>
        </div>
      </div>
    )
  }

  if (submitted) {
    return (
      <div style={{ background: C.graphite, minHeight: '100vh' }} className="flex items-center justify-center px-4">
        <div style={{ background: C.graphite2, border: `1px solid ${C.cyan}28`, padding: 48, maxWidth: 420, width: '100%', textAlign: 'center' }}>
          <div style={{ background: C.cyan, width: 48, height: 48, margin: '0 auto 20px' }} className="flex items-center justify-center">
            <svg width={24} height={24} fill="none" stroke={C.graphite} strokeWidth={2.5}><polyline points="4,12 10,18 20,6" /></svg>
          </div>
          <h2 style={{ color: C.deck, fontSize: 22, fontWeight: 700, marginBottom: 12 }}>{t('Check your email')}</h2>
          <p style={{ color: C.steel, fontSize: 14, lineHeight: 1.7, marginBottom: 28 }}>
            {t('We sent a confirmation link to {email}. Follow it to activate your account.', { email: form.email })}
          </p>
          <button style={{ color: C.steelDim, fontSize: 13, textDecoration: 'underline' }}>{t('Resend (available after 60s)')}</button>
        </div>
      </div>
    )
  }

  const inp = (err?: string): React.CSSProperties => ({
    border: `1px solid ${err ? C.red : C.steelDim}`, color: C.deck, fontSize: 14,
    padding: '10px 12px', width: '100%', outline: 'none', fontFamily: 'Inter, sans-serif',
    background: C.graphite, transition: 'border-color 0.15s', borderRadius: 0,
  })
  const lbl: React.CSSProperties = { color: C.steel, fontSize: 12, fontWeight: 500, display: 'block', marginBottom: 5 }
  const err: React.CSSProperties = { color: C.red, fontSize: 12, marginTop: 4 }
  const primaryBtn: React.CSSProperties = { background: C.blue, color: C.deck, fontSize: 14, fontWeight: 600, padding: '12px 0', width: '100%', border: 'none', cursor: 'pointer' }

  return (
    <div style={{ background: C.graphite, minHeight: '100vh', paddingTop: '3.5rem' }} className="flex flex-col items-center justify-center px-4 py-12">
      {telegramOpen && <TelegramAuth mode="signin" onClose={() => setTelegramOpen(false)} />}
      <button onClick={() => setPage('home')} className="flex items-center gap-2 mb-8">
        <div style={{ background: C.cyan }} className="w-8 h-8 flex items-center justify-center">
          <GridIcon size={16} color={C.graphite} />
        </div>
        <span style={{ fontFamily: "'JetBrains Mono',monospace", color: C.deck, letterSpacing: '0.06em', fontSize: 14, fontWeight: 600 }}>PUZZLESTOW</span>
      </button>

      <div style={{ perspective: '1200px', width: '100%', maxWidth: 440 }}>
        <div style={{ position: 'relative', transformStyle: 'preserve-3d', transition: 'transform 0.55s cubic-bezier(0.4,0.2,0.2,1)', transform: isSignUp ? 'rotateY(180deg)' : 'rotateY(0deg)', minHeight: 540 }}>

          {/* Sign In — front */}
          <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}>
            <div style={{ background: C.graphite2, border: `1px solid ${C.cyan}28`, padding: '36px 36px 32px' }}>
              <h2 style={{ color: C.deck, fontSize: 22, fontWeight: 700, marginBottom: 6 }}>{t('Sign In')}</h2>
              <p style={{ color: C.steel, fontSize: 13, marginBottom: 24 }}>
                {t('New here?')}{' '}
                <button onClick={() => setIsSignUp(true)} style={{ color: C.cyan, fontWeight: 600, textDecoration: 'underline' }}>{t('Create an account')}</button>
              </p>
              <div className="flex flex-col gap-4">
                <div>
                  <label style={lbl}>{t('Email')}</label>
                  <input type="email" value={signIn.email} onChange={e => updSignIn('email', e.target.value)} placeholder="you@example.com" style={inp(errors.signInEmail)} />
                  {errors.signInEmail && <p style={err}>{errors.signInEmail}</p>}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label style={lbl}>{t('Password')}</label>
                    <button onClick={() => { setForgotEmail(signIn.email); setForgotError(''); setForgotSent(false); setShowForgot(true) }} style={{ color: C.cyan, fontSize: 12 }}>{t('Forgot password?')}</button>
                  </div>
                  <PasswordField value={signIn.password} onChange={v => updSignIn('password', v)} placeholder="••••••••"
                    showLabel={t('Show')} hideLabel={t('Hide')} style={inp(errors.signInPassword)} />
                  {errors.signInPassword && <p style={err}>{errors.signInPassword}</p>}
                </div>
                <button onClick={handleSubmit} disabled={submitting} style={{ ...primaryBtn, opacity: submitting ? 0.6 : 1, cursor: submitting ? 'default' : 'pointer' }} onMouseOver={e => (e.currentTarget.style.filter = 'brightness(0.9)')} onMouseOut={e => (e.currentTarget.style.filter = '')}>
                  {submitting ? t('Signing in…') : t('Sign in')}
                </button>
                <div style={{ borderTop: `1px solid ${C.steelDim}40`, paddingTop: 16 }}>
                  <button onClick={() => setTelegramOpen(true)} style={{ border: `1px solid ${C.cyan}50`, color: C.cyan, background: `${C.cyan}10`, fontSize: 13, fontWeight: 500, padding: '10px 0', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                    <TelegramIcon size={16} />
                    {t('Continue with Telegram')}
                    <span style={{ color: C.steelDim, fontSize: 11 }}>{t('(optional)')}</span>
                  </button>
                  <p style={{ color: C.steelDim, fontSize: 11, marginTop: 6, textAlign: 'center' }}>{t('Telegram signs you in, or attaches to the account you are already using. Email stays available either way.')}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Sign Up — back */}
          <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)', overflowY: 'auto' }}>
            <div style={{ background: C.graphite2, border: `1px solid ${C.cyan}28`, padding: '36px 36px 32px' }}>
              <h2 style={{ color: C.deck, fontSize: 22, fontWeight: 700, marginBottom: 6 }}>{t('Create Account')}</h2>
              <p style={{ color: C.steel, fontSize: 13, marginBottom: 24 }}>
                {t('Already registered?')}{' '}
                <button onClick={() => { setIsSignUp(false); setErrors({}) }} style={{ color: C.cyan, fontWeight: 600, textDecoration: 'underline' }}>{t('Sign in')}</button>
              </p>
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label style={lbl}>{t('First Name')}</label>
                    <input value={form.firstName} onChange={e => upd('firstName', e.target.value)} style={inp(errors.firstName)} />
                    {errors.firstName && <p style={err}>{errors.firstName}</p>}
                  </div>
                  <div>
                    <label style={lbl}>{t('Last Name')}</label>
                    <input value={form.lastName} onChange={e => upd('lastName', e.target.value)} style={inp(errors.lastName)} />
                    {errors.lastName && <p style={err}>{errors.lastName}</p>}
                  </div>
                </div>
                <div>
                  <label style={lbl}>{t('Address')}</label>
                  <input value={form.addr} onChange={e => upd('addr', e.target.value)} style={inp(errors.addr)} />
                  {errors.addr && <p style={err}>{errors.addr}</p>}
                </div>
                <div>
                  <label style={lbl}>{t('Birth date')} <span style={{ color: C.steelDim }}>({t('optional')})</span></label>
                  <input type="date" value={form.birth} onChange={e => upd('birth', e.target.value)} style={inp()} />
                </div>
                <div>
                  <label style={lbl}>{t('Nickname')}</label>
                  <input value={form.nickname} onChange={e => upd('nickname', e.target.value)} placeholder={t('Optional')} style={{ ...inp(), fontFamily: "'JetBrains Mono',monospace" }} />
                </div>
                <label className="flex items-start gap-3 cursor-pointer">
                  <Checkbox checked={form.useNickname} onChange={() => upd('useNickname', !form.useNickname)} />
                  <div>
                    <span style={{ color: C.deck, fontSize: 13, fontWeight: 500 }}>{t('Use nickname on PuzzleStow')}</span>
                    <p style={{ color: C.steelDim, fontSize: 11, lineHeight: 1.5, marginTop: 2 }}>{t('Your nickname replaces your display name on leaderboards, match history, and badges — in PuzzleStow only, not on PairSec service bookings.')}</p>
                  </div>
                </label>
                <div>
                  <label style={lbl}>{t('Email')}</label>
                  <input type="email" value={form.email} onChange={e => upd('email', e.target.value)} placeholder="you@example.com" style={inp(errors.email)} />
                  {errors.email && <p style={err}>{errors.email}</p>}
                </div>
                <div>
                  <label style={lbl}>{t('Password')}</label>
                  <PasswordField value={form.password} onChange={v => upd('password', v)} placeholder="Minimum 8 characters"
                    showLabel={t('Show')} hideLabel={t('Hide')} style={inp(errors.password)} />
                  {errors.password && <p style={err}>{errors.password}</p>}
                </div>
                <div>
                  <label style={lbl}>{t('Confirm Password')}</label>
                  <PasswordField value={form.confirm} onChange={v => upd('confirm', v)}
                    showLabel={t('Show')} hideLabel={t('Hide')} style={inp(errors.confirm)} />
                  {errors.confirm && <p style={err}>{errors.confirm}</p>}
                </div>
                <label className="flex items-start gap-3 cursor-pointer">
                  <Checkbox checked={form.agree} onChange={() => upd('agree', !form.agree)} />
                  <span style={{ color: errors.agree ? C.red : C.steel, fontSize: 13 }}>{t('I have read and agree to the game rules and terms of use')}</span>
                </label>
                {errors.agree && <p style={err}>{errors.agree}</p>}
                <label className="flex items-start gap-3 cursor-pointer">
                  <Checkbox checked={form.sendNews} onChange={() => upd('sendNews', !form.sendNews)} />
                  <span style={{ color: C.steel, fontSize: 13 }}>{t('Send me news and updates about PuzzleStow')}</span>
                </label>
                <button onClick={handleSubmit} disabled={submitting} style={{ ...primaryBtn, opacity: submitting ? 0.6 : 1, cursor: submitting ? 'default' : 'pointer' }} onMouseOver={e => (e.currentTarget.style.filter = 'brightness(0.9)')} onMouseOut={e => (e.currentTarget.style.filter = '')}>
                  {submitting ? t('Creating account…') : t('Create Account')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
