// Webhook contract: secret header, text-only updates, migration/config wiring.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isTextUpdate, verifyWebhookSecret } from '../../supabase/functions/telegram-webhook/logic.ts'

describe('telegram-webhook request gate', () => {
  it('requires the exact secret token header', () => {
    const headers = new Headers({ 'x-telegram-bot-api-secret-token': 's3cret' })
    expect(verifyWebhookSecret(headers, 's3cret')).toBe(true)
    expect(verifyWebhookSecret(headers, 'other')).toBe(false)
    expect(verifyWebhookSecret(new Headers(), 's3cret')).toBe(false)
    expect(verifyWebhookSecret(headers, '')).toBe(false)
  })

  it('accepts only text messages with a chat id', () => {
    expect(isTextUpdate({ update_id: 1, message: { chat: { id: 10 }, text: '/help' } })).toBe(true)
    expect(isTextUpdate({ update_id: 2, message: { chat: { id: 10 } } })).toBe(false)
    expect(isTextUpdate({ update_id: 3, message: { text: 'hi' } })).toBe(false)
    expect(isTextUpdate({ message: { chat: { id: 10 }, text: 'hi' } })).toBe(false)
    expect(isTextUpdate({ update_id: 4, edited_message: { chat: { id: 10 }, text: 'hi' } })).toBe(false)
  })
})

describe('telegram-webhook deployment wiring', () => {
  it('migration adds session state and idempotency ledger', () => {
    const sql = readFileSync(resolve('supabase/migrations/20261204233000_expand_tg_bot_sessions.sql'), 'utf8')
    expect(sql).toContain('add column if not exists state jsonb')
    expect(sql).toContain('create table if not exists public.tg_bot_updates')
    expect(sql).toContain('enable row level security')
  })

  it('runs without a Supabase JWT (Telegram uses its own header)', () => {
    const config = readFileSync(resolve('supabase/config.toml'), 'utf8')
    expect(config).toMatch(/\[functions\.telegram-webhook\][\s\S]*verify_jwt = false/)
  })
})
