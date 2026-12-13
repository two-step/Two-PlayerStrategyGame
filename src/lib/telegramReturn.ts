// Pure helpers for the mobile Telegram return page. Kept out of the component
// so fast-refresh stays component-only and the URL rules can be unit-tested.

export const CALLBACK_SCHEME = 'mobile://auth/telegram'

/**
 * Expo Go does not use app.json's scheme: Linking.createURL returns
 * `exp://<dev-server>:8081/--/auth/telegram` (or `exps://` for HTTPS dev).
 * Accept that verbatim, plus the standalone `mobile://auth/telegram`.
 */
export function callbackScheme(value: string | null): string {
  if (!value) return CALLBACK_SCHEME
  if (/^exp(?:s)?:\/\/[^?#]+\/--\/auth\/telegram$/i.test(value)) return value
  return /^[a-z][a-z0-9+.-]*:\/\/auth\/telegram$/i.test(value) ? value : CALLBACK_SCHEME
}

/** Chrome Custom Tabs ignore plain `exp://` links; Android `intent:` works. */
export function androidIntent(url: string): string {
  const match = url.match(/^(exp(?:s)?):\/\/([^?#]+)(\?[^#]*)?/i)
  if (!match) return url
  return `intent://${match[2]}${match[3] ?? ''}#Intent;scheme=${match[1].toLowerCase()};package=host.exp.exponent;end`
}
