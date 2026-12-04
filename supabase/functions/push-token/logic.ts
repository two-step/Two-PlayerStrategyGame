// Pure validation for the push-token registration endpoint.

export type PushPlatform = 'ios' | 'android' | 'web'

export interface RegisterPushTokenInput {
  action: 'register'
  token: string
  platform: PushPlatform
}

export interface RevokePushTokenInput {
  action: 'revoke'
  token: string
}

export type PushTokenInput = RegisterPushTokenInput | RevokePushTokenInput

export type PushTokenCheck =
  | { ok: true; value: PushTokenInput }
  | { ok: false; error: string }

// Expo formats: ExpoPushToken[...] (new) and expo[...] (legacy).
const TOKEN = /^(ExpoPushToken\[[^\]]+\]|expo\[[^\]]+\])$/

export function validatePushTokenBody(body: unknown): PushTokenCheck {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'Body must be a JSON object' }
  }
  const raw = body as Record<string, unknown>
  if (raw.action !== 'register' && raw.action !== 'revoke') {
    return { ok: false, error: 'action must be register or revoke' }
  }
  if (typeof raw.token !== 'string' || !TOKEN.test(raw.token)) {
    return { ok: false, error: 'token must be a valid Expo push token' }
  }
  if (raw.action === 'revoke') {
    return { ok: true, value: { action: 'revoke', token: raw.token } }
  }
  if (raw.platform !== 'ios' && raw.platform !== 'android' && raw.platform !== 'web') {
    return { ok: false, error: 'platform must be ios, android or web' }
  }
  return { ok: true, value: { action: 'register', token: raw.token, platform: raw.platform } }
}
