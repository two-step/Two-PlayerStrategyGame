import { createHash, createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  resolveTelegramLink,
  safeTelegramName,
  telegramCheckString,
  telegramUserEmail,
  validateTelegramPayload,
  verifyTelegramSignature,
} from '../../supabase/functions/telegram-auth/logic.ts'

const NOW = 1_800_000_000
const HASH = 'a'.repeat(64)
const BOT_TOKEN = '123456:test-bot-token'

/** Independent implementation of Telegram's documented legacy algorithm. */
function telegramSign(fields: Record<string, string | number>, token = BOT_TOKEN): string {
  const check = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join('\n')
  const secret = createHash('sha256').update(token).digest()
  return createHmac('sha256', secret).update(check).digest('hex')
}

describe('telegram-auth Edge Function — payload validation', () => {
  it('builds Telegram’s sorted check string without the hash', () => {
    expect(telegramCheckString({
      username: ' lodar ',
      id: 42,
      hash: HASH,
      first_name: 'Sergey',
    })).toBe('first_name=Sergey\nid=42\nusername= lodar ')
  })

  it('accepts a fresh payload and normalizes optional fields', () => {
    const checked = validateTelegramPayload({
      id: '42',
      first_name: 'Sergey',
      last_name: 'V',
      auth_date: NOW - 30,
      hash: HASH.toUpperCase(),
    }, NOW)
    expect(checked.ok).toBe(true)
    expect(checked.value).toEqual({
      id: 42,
      first_name: 'Sergey',
      last_name: 'V',
      auth_date: NOW - 30,
      hash: HASH,
    })
  })

  it('rejects stale, future and malformed payloads', () => {
    const base = { id: 42, first_name: 'Sergey', auth_date: NOW, hash: HASH }
    expect(validateTelegramPayload(base, NOW + 16 * 60).ok).toBe(false)
    expect(validateTelegramPayload(base, NOW - 120).ok).toBe(false)
    expect(validateTelegramPayload({ ...base, id: 0 }, NOW).ok).toBe(false)
    expect(validateTelegramPayload({ ...base, hash: 'xyz' }, NOW).ok).toBe(false)
  })

  it('derives a stable account identity and display name', () => {
    expect(telegramUserEmail(42)).toBe('telegram-42@users.puzzlestow.local')
    expect(safeTelegramName({ id: 42, first_name: 'Sergey', last_name: 'V', auth_date: NOW, hash: HASH }))
      .toBe('Sergey V')
    expect(safeTelegramName({ id: 42, first_name: '', username: 'lodar', auth_date: NOW, hash: HASH }))
      .toBe('lodar')
  })
})

describe('telegram-auth Edge Function — Telegram HMAC', () => {
  const fields = {
    id: '42',
    first_name: 'Sergey',
    last_name: 'V',
    username: 'lodar',
    auth_date: String(NOW - 10),
  }

  it('accepts a signature made with SHA256(bot_token) as the secret key', async () => {
    const payload = { ...fields, hash: telegramSign(fields) }
    const checked = validateTelegramPayload(payload, NOW)
    expect(checked.ok).toBe(true)
    expect(await verifyTelegramSignature(checked.signedFields!, payload.hash, BOT_TOKEN)).toBe(true)
  })

  it('rejects a signature made with the raw token (the old bug)', async () => {
    const check = Object.keys(fields).sort().map((key) => `${key}=${fields[key]}`).join('\n')
    const rawTokenHash = createHmac('sha256', BOT_TOKEN).update(check).digest('hex')
    expect(await verifyTelegramSignature(fields, rawTokenHash, BOT_TOKEN)).toBe(false)
  })

  it('keeps every signed field, including optional ones, in the check string', async () => {
    const extra = { ...fields, allows_write_to_pm: 'true' }
    const checked = validateTelegramPayload({ ...extra, hash: telegramSign(extra) }, NOW)
    expect(checked.ok).toBe(true)
    expect({ ...checked.signedFields }).toEqual(extra)
    const hash = telegramSign(extra)
    expect(await verifyTelegramSignature(checked.signedFields!, hash, BOT_TOKEN)).toBe(true)
    expect(await verifyTelegramSignature(fields, hash, BOT_TOKEN)).toBe(false)
  })

  it('rejects a payload signed with a different bot token', async () => {
    const hash = telegramSign(fields, '999:other-bot')
    expect(await verifyTelegramSignature(fields, hash, BOT_TOKEN)).toBe(false)
  })
})

describe('telegram-auth Edge Function — linking to a signed-in account', () => {
  it('links a free Telegram id', () => {
    expect(resolveTelegramLink('me', null)).toBe('link')
  })

  it('is a no-op when the same account already owns it', () => {
    expect(resolveTelegramLink('me', 'me')).toBe('already')
  })

  it('refuses to steal an id owned by another account', () => {
    expect(resolveTelegramLink('me', 'someone-else')).toBe('conflict')
  })
})
