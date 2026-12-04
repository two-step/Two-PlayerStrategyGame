import { describe, expect, it } from 'vitest'
import { validatePushTokenBody } from '../../supabase/functions/push-token/logic.ts'

const TOKEN = 'ExpoPushToken[abc123-def456]'

describe('push-token Edge Function — validation', () => {
  it('accepts new and legacy Expo token formats', () => {
    expect(validatePushTokenBody({ action: 'register', token: TOKEN, platform: 'ios' }).ok).toBe(true)
    expect(validatePushTokenBody({ action: 'register', token: 'expo[abc]', platform: 'android' }).ok).toBe(true)
    expect(validatePushTokenBody({ action: 'revoke', token: TOKEN }).ok).toBe(true)
  })

  it('rejects arbitrary strings and unknown platforms', () => {
    expect(validatePushTokenBody({ action: 'register', token: 'abc', platform: 'ios' }).ok).toBe(false)
    expect(validatePushTokenBody({ action: 'register', token: TOKEN, platform: 'windows' }).ok).toBe(false)
    expect(validatePushTokenBody({ action: 'delete', token: TOKEN }).ok).toBe(false)
    expect(validatePushTokenBody(null).ok).toBe(false)
  })

  it('does not require a platform to revoke', () => {
    const checked = validatePushTokenBody({ action: 'revoke', token: TOKEN, platform: 'ios' })
    expect(checked.ok).toBe(true)
    if (checked.ok) expect(checked.value).toEqual({ action: 'revoke', token: TOKEN })
  })
})
