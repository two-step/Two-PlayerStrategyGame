// Telegram sign-in / link dialog.
//
// The Login Widget can only be rendered on the host registered for the bot
// (www.puzzlestow.com) and only over HTTPS, so the dialog is explicit about that
// instead of failing silently. `data-onauth` is used rather than `data-auth-url`:
// the callback keeps the exchange in this tab, while auth-url would navigate a
// popup away and leave the page the user is looking at signed out.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { useLang } from '../lib/I18nContext'
import {
  completeTelegramAuth,
  TELEGRAM_BOT,
  TELEGRAM_BOT_URL,
  TELEGRAM_WIDGET_HOST,
  type TelegramAuthMode,
  type TelegramWidgetUser,
} from '../lib/telegramAuth'

const GRAPHITE_2 = '#22262F'
const STEEL = '#A3A9B5'
const STEEL_DIM = '#6B7280'
const CYAN = '#1FA7A3'
const FAIRPLAY = '#D6456F'

declare global {
  interface Window {
    onTelegramAuth?: (user: TelegramWidgetUser) => void
  }
}

const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 300,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 20,
  background: '#0b0d11d9',
  backdropFilter: 'blur(3px)',
}

const cardStyle: CSSProperties = {
  position: 'relative',
  width: '100%',
  maxWidth: 380,
  padding: '26px 24px 22px',
  border: `1px solid ${CYAN}30`,
  background: GRAPHITE_2,
  textAlign: 'center',
}

const labelStyle: CSSProperties = {
  color: CYAN,
  fontFamily: "'JetBrains Mono',monospace",
  fontSize: 11,
  letterSpacing: '0.1em',
  marginBottom: 10,
}

const titleStyle: CSSProperties = { color: '#F5F7FA', fontSize: 19, fontWeight: 700, marginBottom: 8 }
const hintStyle: CSSProperties = { color: STEEL, fontSize: 13, lineHeight: 1.6, marginBottom: 18 }
const noteStyle: CSSProperties = { color: STEEL_DIM, fontSize: 11, lineHeight: 1.6, marginTop: 14 }

const closeStyle: CSSProperties = {
  position: 'absolute',
  top: 10,
  right: 12,
  color: STEEL_DIM,
  fontSize: 20,
  lineHeight: 1,
  padding: 4,
}

export interface TelegramAuthProps {
  /** signin installs a session; link attaches telegram_id to the signed-in account. */
  mode: TelegramAuthMode
  onClose: () => void
  /** Called after a successful link so the profile can reload the row. */
  onLinked?: () => void
}

export function TelegramAuth({ mode, onClose, onLinked }: TelegramAuthProps) {
  const { t } = useLang()
  const slot = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleUser = useCallback(async (user: TelegramWidgetUser) => {
    setBusy(true)
    setError(null)
    const result = await completeTelegramAuth(user, mode)
    if (!result.ok) {
      setBusy(false)
      setError(t(result.error ?? 'Telegram did not confirm the sign-in. Try again.'))
      return
    }
    if (mode === 'link') {
      setBusy(false)
      onLinked?.()
      onClose()
      return
    }
    // A full reload is the honest hand-off: the session is already in storage,
    // and the app boots signed in with a freshly loaded profile.
    window.location.replace('/')
  }, [mode, onClose, onLinked, t])

  // The widget calls a global by name, so the callback is kept in a ref and the
  // script is injected once — a re-render must not swap the widget out mid-login.
  const callbackRef = useRef(handleUser)
  useEffect(() => { callbackRef.current = handleUser }, [handleUser])

  useEffect(() => {
    window.onTelegramAuth = (user: TelegramWidgetUser) => { void callbackRef.current(user) }
    const host = slot.current
    const script = document.createElement('script')
    script.async = true
    script.src = 'https://telegram.org/js/telegram-widget.js?22'
    script.setAttribute('data-telegram-login', TELEGRAM_BOT)
    script.setAttribute('data-size', 'large')
    script.setAttribute('data-radius', '8')
    script.setAttribute('data-onauth', 'onTelegramAuth(user)')
    script.onerror = () => setError(t('The Telegram widget could not load. Check your connection and try again.'))
    host?.replaceChildren(script)
    return () => {
      host?.replaceChildren()
      delete window.onTelegramAuth
    }
  }, [t])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const wrongHost = typeof window !== 'undefined' && window.location.hostname !== TELEGRAM_WIDGET_HOST

  return (
    <div style={overlayStyle} role="dialog" aria-modal="true" aria-label={t('Continue with Telegram')}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div style={cardStyle}>
        <button style={closeStyle} onClick={onClose} aria-label={t('Close')}>×</button>
        <p style={labelStyle}>PUZZLESTOW</p>
        <h2 style={titleStyle}>
          {mode === 'link' ? t('Link Telegram') : t('Continue with Telegram')}
        </h2>
        <p style={hintStyle}>
          {mode === 'link'
            ? t('Confirm your Telegram account to attach it to this profile. The bot and the site will then share one player.')
            : t('Confirm your Telegram account to sign in or create a PuzzleStow account.')}
        </p>
        <div ref={slot} style={{ display: 'flex', justifyContent: 'center', minHeight: 48 }} />
        {busy ? <p style={noteStyle}>{t('Signing in…')}</p> : null}
        {error ? <p style={{ ...noteStyle, color: FAIRPLAY }}>{error}</p> : null}
        {wrongHost ? (
          <p style={noteStyle}>
            {t('The Telegram widget only works on {host}. Open that address to sign in with Telegram.', { host: TELEGRAM_WIDGET_HOST })}
          </p>
        ) : null}
        <p style={noteStyle}>
          <a href={TELEGRAM_BOT_URL} target="_blank" rel="noreferrer" style={{ color: CYAN }}>
            @{TELEGRAM_BOT}
          </a>
        </p>
      </div>
    </div>
  )
}
