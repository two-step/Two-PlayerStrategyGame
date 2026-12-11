// Supabase-backed BotSessionStore for the webhook Edge Function.
// Service role only — RLS gives no anon/authenticated write access here.

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import { deserializeSession, serializeSession, type BotSessionStore } from '../../../bot/sessionStore.ts'
import type { BotTopics, BotTopicStore } from '../../../bot/topics.ts'
import type { BotLangStore } from '../../../bot/langStore.ts'
import { langFromStored } from '../../../bot/langStore.ts'
import type { BotSession } from '../../../bot/game.ts'

export function createServiceDb(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Function is not configured: SUPABASE_URL / SERVICE_ROLE_KEY missing')
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}

export class SupabaseSessionStore implements BotSessionStore {
  constructor(private readonly db: SupabaseClient) {}

  async load(chatId: number): Promise<BotSession | null> {
    const { data, error } = await this.db
      .from('tg_bot_sessions')
      .select('state')
      .eq('chat_id', chatId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    return data ? deserializeSession((data as { state: unknown }).state) : null
  }

  async save(session: BotSession): Promise<void> {
    // MVP is a private chat: Telegram user id == chat id. Group relay is a
    // separate product decision and would need a real telegram_user_id field.
    const { error } = await this.db.from('tg_bot_sessions').upsert({
      telegram_user_id: session.chatId,
      chat_id: session.chatId,
      locale: session.lang,
      state: serializeSession(session),
    }, { onConflict: 'telegram_user_id' })
    if (error) throw new Error(error.message)
  }

  async remove(chatId: number): Promise<void> {
    const { error } = await this.db.from('tg_bot_sessions').delete().eq('chat_id', chatId)
    if (error) throw new Error(error.message)
  }
}

/** Язык /lang живёт дольше партии: отдельная строка на пользователя. */
export class SupabaseLangStore implements BotLangStore {
  constructor(private readonly db: SupabaseClient) {}

  async load(chatId: number): Promise<'ru' | 'be' | 'en' | null> {
    const { data, error } = await this.db
      .from('tg_bot_langs')
      .select('lang')
      .eq('telegram_user_id', chatId)
      .maybeSingle()
    // Язык — не критичный путь: до применения миграции бот продолжает работать,
    // а /lang живёт в памяти тёплого изолята (или берётся из language_code).
    if (error) {
      console.error('tg_bot_langs load failed', error.message)
      return null
    }
    return data ? langFromStored((data as { lang: unknown }).lang) : null
  }

  async save(chatId: number, lang: 'ru' | 'be' | 'en'): Promise<void> {
    const { error } = await this.db.from('tg_bot_langs').upsert({
      telegram_user_id: chatId,
      lang,
    }, { onConflict: 'telegram_user_id' })
    if (error) console.error('tg_bot_langs save failed', error.message)
  }
}

/**
 * Topic ids survive the end of a game: sessions are deleted, topics are not.
 * RLS stays service_role-only — the bot is the only writer.
 */
export class SupabaseTopicStore implements BotTopicStore {
  constructor(private readonly db: SupabaseClient) {}

  async load(chatId: number): Promise<BotTopics | null> {
    const { data, error } = await this.db
      .from('tg_bot_topics')
      .select('game_topic_id, daily_topic_id, review_topic_id')
      .eq('telegram_user_id', chatId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!data) return null
    const row = data as { game_topic_id: number; daily_topic_id: number; review_topic_id: number }
    return { game: row.game_topic_id, daily: row.daily_topic_id, review: row.review_topic_id }
  }

  async save(chatId: number, topics: BotTopics): Promise<void> {
    const { error } = await this.db.from('tg_bot_topics').upsert({
      telegram_user_id: chatId,
      game_topic_id: topics.game,
      daily_topic_id: topics.daily,
      review_topic_id: topics.review,
    }, { onConflict: 'telegram_user_id' })
    if (error) throw new Error(error.message)
  }
}

/** Insert-first dedupe. Returns false when this update_id was already handled. */
export async function claimUpdate(db: SupabaseClient, updateId: number): Promise<boolean> {
  const { error } = await db.from('tg_bot_updates').insert({ update_id: updateId })
  if (!error) return true
  if (error.code === '23505') return false
  throw new Error(error.message)
}

export async function releaseUpdate(db: SupabaseClient, updateId: number): Promise<void> {
  await db.from('tg_bot_updates').delete().eq('update_id', updateId)
}
