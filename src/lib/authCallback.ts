

// The Dev/Test workbench is a local-engine harness, not a production surface.
// `import.meta.env.DEV` is inlined as `false` by `vite build`, so the inlined
// guards below let Rollup remove the page and its PDF-export code entirely.
// `vite dev` and Vitest (mode 'test') keep the harness available.

// Auth emails must return to the canonical host. `puzzlestow.com` 301-redirects to
// `www.puzzlestow.com`; using it as emailRedirectTo made a PKCE recovery code arrive
// in a different origin than the verifier, so the app showed "Link expired" even for
// a freshly sent email. Dev builds keep their local origin.
/** Shared AUTH_EMAIL_ORIGIN used by the extracted pages. */
export const AUTH_EMAIL_ORIGIN = import.meta.env.DEV && typeof window !== 'undefined'
  ? window.location.origin
  : 'https://www.puzzlestow.com';

// Supabase's auth emails (confirm signup / password recovery / email change) redirect
// back to this app with a `type` param in the URL hash (implicit flow) or query string
// (PKCE flow) -- read once, synchronously, on first render, before supabase-js's own
// detectSessionInUrl handling processes and strips it.
/** Shared getAuthRedirectType used by the extracted pages. */
export function getAuthRedirectType(): string | null {
  if (typeof window === 'undefined') return null
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const searchParams = new URLSearchParams(window.location.search)
  return hashParams.get('type') || searchParams.get('type')
}

// Everything an auth callback can carry, read from the URL in one go. Supabase puts the
// implicit-flow tokens in the hash (`#access_token=…&refresh_token=…&type=recovery`) and
// the PKCE code in the query string (`?code=…`); a dead link carries `error`/
// `error_code`/`error_description` instead. supabase-js clears the hash as soon as it
// finishes its own detectSessionInUrl pass, so this must be called synchronously at the
// very start of the recovery effect -- otherwise the parameters are already gone and the
// only thing left to show is a blind timeout ("Link expired").
interface AuthCallbackParams {
  type: string | null
  code: string | null
  accessToken: string | null
  refreshToken: string | null
  errorCode: string | null
  errorDescription: string | null
}

/** Shared readAuthCallbackParams used by the extracted pages. */
export function readAuthCallbackParams(): AuthCallbackParams {
  if (typeof window === 'undefined') {
    return { type: null, code: null, accessToken: null, refreshToken: null, errorCode: null, errorDescription: null }
  }
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const search = new URLSearchParams(window.location.search)
  const pick = (key: string): string | null => hash.get(key) ?? search.get(key)
  return {
    type: pick('type'),
    code: pick('code'),
    accessToken: pick('access_token'),
    refreshToken: pick('refresh_token'),
    errorCode: pick('error_code') ?? pick('error'),
    errorDescription: pick('error_description'),
  }
}

// A dead auth link comes back as `#error=access_denied&error_code=otp_expired&…` with no
// `type` at all, so the app cannot tell which email it belonged to. Treat it as a failed
// recovery: that screen already says "this link has expired or was already used, request
// a new one", which is exactly right, instead of dumping the visitor on Home with nothing.
/** Shared isRecoveryLanding used by the extracted pages. */
export function isRecoveryLanding(): boolean {
  const callback = readAuthCallbackParams()
  return callback.type === 'recovery' || (!!callback.errorCode && !callback.type)
}
