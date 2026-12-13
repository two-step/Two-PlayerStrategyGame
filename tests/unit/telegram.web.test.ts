import { beforeEach, describe, expect, it, vi } from 'vitest'

// The module under test talks to Supabase only through `functions.invoke` and
// `auth.setSession`, so those two are the whole mock surface.
const invoke = vi.fn()
const setSession = vi.fn()

vi.mock('../../src/lib/supabaseClient', () => ({
  supabase: {
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
    auth: { setSession: (...args: unknown[]) => setSession(...args) },
  },
}))

const { completeTelegramAuth, telegramPayload } = await import('../../src/lib/telegramAuth')

const USER = {
  id: 42,
  first_name: 'Sergey',
  last_name: 'V',
  username: 'lodar',
  auth_date: 1_800_000_000,
  hash: 'a'.repeat(64),
  // Fields the widget may add but the function must never see.
  photo_url: 'https://t.me/i/userpic/320/x.jpg',
  extra: 'ignored',
}

beforeEach(() => {
  invoke.mockReset()
  setSession.mockReset()
  setSession.mockResolvedValue({ error: null })
})

describe('telegramPayload', () => {
  it('forwards only the signed fields, as strings', () => {
    expect(telegramPayload(USER)).toEqual({
      id: '42',
      first_name: 'Sergey',
      last_name: 'V',
      username: 'lodar',
      auth_date: '1800000000',
      hash: 'a'.repeat(64),
      photo_url: 'https://t.me/i/userpic/320/x.jpg',
    })
  })

  it('drops empty values instead of sending them as empty strings', () => {
    expect(telegramPayload({ id: 42, first_name: 'S', auth_date: 1, hash: 'b', last_name: '' }))
      .toEqual({ id: '42', first_name: 'S', auth_date: '1', hash: 'b' })
  })
})

describe('completeTelegramAuth', () => {
  it('refuses a payload without a signature before calling the function', async () => {
    const result = await completeTelegramAuth({ id: 42, auth_date: 1 }, 'signin')
    expect(result.ok).toBe(false)
    expect(invoke).not.toHaveBeenCalled()
  })

  it('installs the returned session in signin mode', async () => {
    invoke.mockResolvedValue({
      data: { access_token: 'at', refresh_token: 'rt', user_id: 'u1' },
      error: null,
    })
    const result = await completeTelegramAuth(USER, 'signin')
    expect(result).toEqual({ ok: true })
    expect(setSession).toHaveBeenCalledWith({ access_token: 'at', refresh_token: 'rt' })
  })

  it('never touches the session when linking to an already signed-in account', async () => {
    invoke.mockResolvedValue({ data: { linked: true, user_id: 'u1' }, error: null })
    const result = await completeTelegramAuth(USER, 'link')
    expect(result).toEqual({ ok: true, linked: true })
    expect(setSession).not.toHaveBeenCalled()
  })

  it('surfaces the function’s own error text, not the HTTP status', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: Object.assign(new Error('Edge Function returned a non-2xx status code'), {
        context: new Response(JSON.stringify({ error: 'This Telegram account is already linked to another PuzzleStow account' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
      }),
    })
    const result = await completeTelegramAuth(USER, 'link')
    expect(result.ok).toBe(false)
    expect(result.error).toBe('This Telegram account is already linked to another PuzzleStow account')
  })

  it('reports a missing session instead of pretending to be signed in', async () => {
    invoke.mockResolvedValue({ data: { user_id: 'u1' }, error: null })
    const result = await completeTelegramAuth(USER, 'signin')
    expect(result).toEqual({ ok: false, error: 'Telegram sign-in returned no session' })
    expect(setSession).not.toHaveBeenCalled()
  })

  it('explains a stripped Authorization header instead of showing the raw 401', async () => {
    invoke.mockResolvedValue({
      data: { access_token: 'at', refresh_token: 'rt', user_id: 'u1' },
      error: null,
    })
    setSession.mockResolvedValue({ error: new Error('This endpoint requires a valid Bearer token') })
    const result = await completeTelegramAuth(USER, 'signin')
    expect(result.ok).toBe(false)
    expect(result.error).toBe('The server did not receive your sign-in token. A VPN or proxy browser extension is the usual reason — switch it off for this site and retry.')
  })

  it('never claims a link when the function issued a session instead', async () => {
    // Means the JWT never reached the function: it took the sign-in path and made
    // a second account, so the profile must not be shown as linked.
    invoke.mockResolvedValue({
      data: { access_token: 'at', refresh_token: 'rt', user_id: 'u2' },
      error: null,
    })
    const result = await completeTelegramAuth(USER, 'link')
    expect(result.ok).toBe(false)
    expect(result.error).toContain('did not link')
    expect(setSession).not.toHaveBeenCalled()
  })
})
