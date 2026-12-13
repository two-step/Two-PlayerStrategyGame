import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { supabase } from './lib/supabaseClient'
import { handoffPayload, isValidHandoffCode } from './lib/telegramHandoff'
import { androidIntent, callbackScheme, CALLBACK_SCHEME } from './lib/telegramReturn'

const GRAPHITE = '#1c1f26'
const GRAPHITE_2 = '#22262f'
const GRAPHITE_3 = '#2a2f3a'
const STEEL = '#a3a9b5'
const STEEL_DIM = '#6b7280'
const CYAN = '#1fa7a3'

const DEFAULT_BOT = 'puzzlestow_bot'
const FIELDS = ['id', 'first_name', 'last_name', 'username', 'photo_url', 'auth_date', 'hash'] as const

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

const secondaryStyle: CSSProperties = {
  display: 'block',
  marginTop: 14,
  color: STEEL,
  fontSize: 12,
  textDecoration: 'underline',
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
    // Android Chrome ignores a programmatic `location.replace('mobile://…')` from
    // JS — the signed payload arrived, but the app never opened. `data-auth-url`
    // makes the widget navigate this tab to an ordinary HTTPS page instead; that
    // page renders a real <a href="mobile://…">, which a tap does open.
    const returnUrl = new URL('/tg-return', window.location.origin)
    returnUrl.searchParams.set('app', params.get('app') ?? 'mobile')
    // Expo Go cannot handle `mobile://`; the app passes the scheme it actually
    // uses (from Linking.createURL) so the return page can build the right link.
    const returnTo = params.get('return_to')
    if (returnTo) returnUrl.searchParams.set('return_to', callbackScheme(returnTo))
    const handoff = params.get('handoff')
    if (isValidHandoffCode(handoff)) returnUrl.searchParams.set('handoff', handoff)

    const script = document.createElement('script')
    script.async = true
    script.src = 'https://telegram.org/js/telegram-widget.js?22'
    script.setAttribute('data-telegram-login', bot)
    script.setAttribute('data-size', 'large')
    script.setAttribute('data-radius', '12')
    script.setAttribute('data-auth-url', returnUrl.toString())
    script.onerror = () => setFailed(true)
    host.replaceChildren(script)
    return () => { host.replaceChildren() }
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
  const [{ payload, handoff, target, primary, alternatives, failed }] = useState(() => {
    const source = new URLSearchParams(window.location.search)
    const query = new URLSearchParams()
    for (const field of FIELDS) {
      const value = source.get(field)
      if (value) query.set(field, value)
    }
    if (!query.get('hash') || !query.get('id')) {
      return {
        payload: {} as Record<string, string>,
        handoff: null as string | null,
        target: null as string | null,
        primary: null as string | null,
        alternatives: [] as string[],
        failed: true,
      }
    }
    const fields = handoffPayload(source)
    const code = source.get('handoff')
    const scheme = callbackScheme(source.get('return_to'))
    const withFields = (base: string) => `${base}?${query.toString()}`
    const target = withFields(scheme)
    const intent = androidIntent(target)
    const alternatives = [target !== intent ? target : '', scheme === CALLBACK_SCHEME ? '' : withFields(CALLBACK_SCHEME)]
      .filter(Boolean)
    return {
      payload: fields,
      handoff: isValidHandoffCode(code) ? code : null,
      target,
      primary: intent,
      alternatives,
      failed: false,
    }
  })
  const [handoffStatus, setHandoffStatus] = useState<'idle' | 'sent' | 'error'>('idle')

  useEffect(() => {
    document.title = 'PuzzleStow — возврат в приложение'
    if (!target) return
    const openApp = () => { window.location.replace(target) }
    if (!handoff) {
      openApp()
      return
    }
    let cancelled = false
    // Store the signed fields BEFORE trying the app link: Android may drop the
    // navigation, but the app picks the payload up by polling this code.
    void supabase.functions.invoke('telegram-handoff', {
      body: { op: 'put', code: handoff, payload },
    }).then(({ error }) => {
      if (cancelled) return
      setHandoffStatus(error ? 'error' : 'sent')
      openApp()
    })
    return () => { cancelled = true }
  }, [handoff, payload, target])

  return (
    <div style={pageStyle}>
      <main style={cardStyle}>
        <p style={brandStyle}>PuzzleStow</p>
        <h1 style={titleStyle}>{failed ? 'Данные не получены' : 'Возврат в приложение'}</h1>
        <p style={hintStyle}>
          {failed
            ? 'Telegram не вернул подпись. Вернитесь в приложение и повторите вход.'
            : handoffStatus === 'sent'
              ? 'Готово. Вернитесь в приложение PuzzleStow — вход завершится автоматически.'
              : 'Если приложение не открылось само, нажмите «Открыть PuzzleStow» или просто вернитесь в него.'}
        </p>
        {target ? (
          <>
            <a style={buttonStyle} href={primary ?? target}>
              Открыть PuzzleStow
            </a>
            {alternatives.map((href) => (
              <a key={href} style={secondaryStyle} href={href}>
                {href.startsWith('exp') ? 'Открыть Expo Go напрямую' : 'Открыть standalone-приложение'}
              </a>
            ))}
          </>
        ) : null}
      </main>
    </div>
  )
}
