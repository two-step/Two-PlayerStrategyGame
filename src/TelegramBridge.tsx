import { useEffect, useRef, useState, type CSSProperties } from 'react'

const GRAPHITE = '#1c1f26'
const GRAPHITE_2 = '#22262f'
const GRAPHITE_3 = '#2a2f3a'
const STEEL = '#a3a9b5'
const STEEL_DIM = '#6b7280'
const CYAN = '#1fa7a3'

const CALLBACK_SCHEME = 'mobile://auth/telegram'
const DEFAULT_BOT = 'puzzlestow_bot'
const FIELDS = ['id', 'first_name', 'last_name', 'username', 'photo_url', 'auth_date', 'hash'] as const
type WidgetUser = Partial<Record<(typeof FIELDS)[number], string | number>>

const pageStyle: CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 24,
  background: `radial-gradient(circle at 50% 0%, ${GRAPHITE_2}, ${GRAPHITE} 70%)`,
  color: '#f5f7fa',
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
}

const cardStyle: CSSProperties = {
  width: '100%',
  maxWidth: 380,
  padding: '28px 24px',
  border: `1px solid ${GRAPHITE_3}`,
  borderRadius: 18,
  background: GRAPHITE_2,
  textAlign: 'center',
}

const brandStyle: CSSProperties = {
  margin: '0 0 18px',
  fontSize: 12,
  letterSpacing: '0.18em',
  textTransform: 'uppercase',
  color: CYAN,
}

const titleStyle: CSSProperties = { margin: '0 0 10px', fontSize: 20, lineHeight: 1.3, fontWeight: 600 }
const hintStyle: CSSProperties = { margin: '0 0 22px', fontSize: 14, lineHeight: 1.5, color: STEEL }
const fallbackStyle: CSSProperties = { margin: '16px 0 0', fontSize: 13, lineHeight: 1.5, color: STEEL_DIM }

const buttonStyle: CSSProperties = {
  display: 'inline-block',
  padding: '12px 20px',
  borderRadius: 12,
  background: CYAN,
  color: '#06231f',
  fontSize: 14,
  fontWeight: 600,
  textDecoration: 'none',
}

/**
 * Telegram's Login Widget accepts only a domain linked to the bot with BotFather
 * `/setdomain`; the production host serves `index.html` for every path, so both
 * bridge screens live inside the SPA instead of being separate .html files.
 */
export function TelegramLoginPage() {
  const slot = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    document.title = 'PuzzleStow — вход через Telegram'
    const params = new URLSearchParams(window.location.search)
    const bot = (params.get('bot') || DEFAULT_BOT).replace(/[^A-Za-z0-9_]/g, '')
    const host = slot.current
    if (!bot || !host) {
      setFailed(true)
      return
    }
    // `data-auth-url` opens a popup, which an in-app authentication tab may block.
    // `data-onauth` calls straight back into this page; the page then navigates its
    // own tab to the app scheme, which expo-web-browser hands back to the app.
    const bridge = window as unknown as { onTelegramAuth?: (user: WidgetUser) => void }
    bridge.onTelegramAuth = (user: WidgetUser) => {
      const query = new URLSearchParams()
      for (const field of FIELDS) {
        const value = user[field]
        if (value !== undefined && value !== null && value !== '') query.set(field, String(value))
      }
      if (!query.get('id') || !query.get('hash')) {
        setFailed(true)
        return
      }
      window.location.replace(`mobile://auth/telegram?${query.toString()}`)
    }

    const script = document.createElement('script')
    script.async = true
    script.src = 'https://telegram.org/js/telegram-widget.js?22'
    script.setAttribute('data-telegram-login', bot)
    script.setAttribute('data-size', 'large')
    script.setAttribute('data-radius', '12')
    script.setAttribute('data-onauth', 'onTelegramAuth(user)')
    script.onerror = () => setFailed(true)
    host.replaceChildren(script)
    return () => {
      host.replaceChildren()
      delete bridge.onTelegramAuth
    }
  }, [])

  return (
    <div style={pageStyle}>
      <main style={cardStyle}>
        <p style={brandStyle}>PuzzleStow</p>
        <h1 style={titleStyle}>Вход через Telegram</h1>
        <p style={hintStyle}>Подтвердите аккаунт, чтобы вернуться в приложение.</p>
        <div ref={slot} style={{ display: 'flex', justifyContent: 'center', minHeight: 48 }} />
        {failed ? (
          <p style={fallbackStyle}>
            Не удалось загрузить виджет. Откройте эту страницу из приложения PuzzleStow.
          </p>
        ) : null}
      </main>
    </div>
  )
}

export function TelegramReturnPage() {
  // Read the signed payload once, before the first render: setting state inside the
  // effect triggered a cascading-render lint error, and the URL never changes here.
  const [{ target, failed }] = useState(() => {
    const source = new URLSearchParams(window.location.search)
    const query = new URLSearchParams()
    for (const field of FIELDS) {
      const value = source.get(field)
      if (value) query.set(field, value)
    }
    if (!query.get('hash') || !query.get('id')) return { target: null, failed: true }
    return { target: `${CALLBACK_SCHEME}?${query.toString()}`, failed: false }
  })

  useEffect(() => {
    document.title = 'PuzzleStow — возврат в приложение'
    if (target) window.location.replace(target)
  }, [target])

  return (
    <div style={pageStyle}>
      <main style={cardStyle}>
        <p style={brandStyle}>PuzzleStow</p>
        <h1 style={titleStyle}>{failed ? 'Данные не получены' : 'Возврат в приложение'}</h1>
        <p style={hintStyle}>
          {failed
            ? 'Telegram не вернул подпись. Вернитесь в приложение и повторите вход.'
            : 'Если приложение не открылось само, нажмите кнопку ниже.'}
        </p>
        {target ? (
          <a style={buttonStyle} href={target}>
            Открыть PuzzleStow
          </a>
        ) : null}
      </main>
    </div>
  )
}
