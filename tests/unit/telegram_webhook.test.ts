// Webhook contract: secret header, accepted update kinds, migration/config wiring.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isBotUpdate, verifyWebhookSecret } from '../../supabase/functions/telegram-webhook/logic.ts'

describe('telegram-webhook request gate', () => {
  it('requires the exact secret token header', () => {
    const headers = new Headers({ 'x-telegram-bot-api-secret-token': 's3cret' })
    expect(verifyWebhookSecret(headers, 's3cret')).toBe(true)
    expect(verifyWebhookSecret(headers, 'other')).toBe(false)
    expect(verifyWebhookSecret(new Headers(), 's3cret')).toBe(false)
    expect(verifyWebhookSecret(headers, '')).toBe(false)
  })

  it('accepts text messages with a chat id', () => {
    expect(isBotUpdate({ update_id: 1, message: { chat: { id: 10 }, text: '/help' } })).toBe(true)
    expect(isBotUpdate({ update_id: 2, message: { chat: { id: 10 } } })).toBe(false)
    expect(isBotUpdate({ update_id: 3, message: { text: 'hi' } })).toBe(false)
    expect(isBotUpdate({ message: { chat: { id: 10 }, text: 'hi' } })).toBe(false)
    expect(isBotUpdate({ update_id: 4, edited_message: { chat: { id: 10 }, text: 'hi' } })).toBe(false)
    expect(isBotUpdate({ update_id: 6, message: { chat: { id: 10 }, text: '16', message_thread_id: 42 } })).toBe(true)
  })

  it('accepts inline button presses — otherwise the spinner never stops', () => {
    const press = {
      update_id: 5,
      callback_query: {
        id: 'cb-1',
        data: 'a:play',
        from: { id: 10, language_code: 'ru' },
        message: { message_id: 77, chat: { id: 10 }, message_thread_id: 42 },
      },
    }
    expect(isBotUpdate(press)).toBe(true)
    expect(isBotUpdate({ ...press, callback_query: { ...press.callback_query, data: undefined } })).toBe(false)
    expect(isBotUpdate({ ...press, callback_query: { ...press.callback_query, id: undefined } })).toBe(false)
    expect(isBotUpdate({ ...press, callback_query: { ...press.callback_query, message: undefined } })).toBe(false)
    expect(isBotUpdate({ ...press, callback_query: { ...press.callback_query, message: { message_id: 1, chat: {} } } })).toBe(false)
  })

  it('accepts widget queries — the widget promise must be answered', () => {
    const query = {
      update_id: 9,
      widget_query: {
        id: 'wq-1',
        data: 'p:10:0:0',
        from: { id: 10, language_code: 'ru' },
        chat: { id: 10 },
        message_id: 77,
      },
    }
    expect(isBotUpdate(query)).toBe(true)
    expect(isBotUpdate({ ...query, widget_query: { ...query.widget_query, data: undefined } })).toBe(false)
    expect(isBotUpdate({ ...query, widget_query: { ...query.widget_query, chat: undefined, from: undefined } })).toBe(false)
  })
})

describe('telegram-webhook deployment wiring', () => {
  it('migration adds session state and idempotency ledger', () => {
    const sql = readFileSync(resolve('supabase/migrations/20261204233000_expand_tg_bot_sessions.sql'), 'utf8')
    expect(sql).toContain('add column if not exists state jsonb')
    expect(sql).toContain('create table if not exists public.tg_bot_updates')
    expect(sql).toContain('enable row level security')
  })

  it('migration keeps topic ids after a game is deleted', () => {
    const sql = readFileSync(resolve('supabase/migrations/20261205230000_create_tg_bot_topics.sql'), 'utf8')
    expect(sql).toContain('create table if not exists public.tg_bot_topics')
    expect(sql).toContain('game_topic_id bigint not null')
    expect(sql).toContain('enable row level security')
  })

  it('runs without a Supabase JWT (Telegram uses its own header)', () => {
    const config = readFileSync(resolve('supabase/config.toml'), 'utf8')
    expect(config).toMatch(/\[functions\.telegram-webhook\][\s\S]*verify_jwt = false/)
  })
})
