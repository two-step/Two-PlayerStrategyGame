// Supabase Edge Function: Telegram webhook for @puzzlestow_bot.
//
// Telegram posts each update here. The secret token header is checked before
// any work; update_id is deduped through tg_bot_updates; the whole BotSession
// is loaded from / saved to tg_bot_sessions.state. The game logic is the SAME
// bot/game.ts + bot/handlers.ts used by local long polling — no fork.
//
// Secrets: BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.

import { FIGURE_FIXTURE } from '../../../bot/figures.fixture.ts'
import { figuresFromFixture } from '../../../bot/figureGeometry.ts'
import { routeUpdate } from '../../../bot/handlers.ts'
import type { TgUpdate } from '../../../bot/api.ts'
import { isBotUpdate, verifyWebhookSecret } from './logic.ts'
import { claimUpdate, createServiceDb, releaseUpdate, SupabaseLangStore, SupabaseSessionStore, SupabaseTopicStore } from './store.ts'

const FIGURES = figuresFromFixture(FIGURE_FIXTURE)

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405)

  const secret = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? ''
  if (!verifyWebhookSecret(req.headers, secret)) return reply({ error: 'Invalid secret' }, 401)

  const token = Deno.env.get('BOT_TOKEN')
  if (!token) return reply({ error: 'Function is not configured' }, 500)

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return reply({ error: 'Invalid JSON' }, 400)
  }
  if (!isBotUpdate(body)) return reply({ ok: true }) // other update kinds are ignored

  const update = body as TgUpdate
  try {
    const db = createServiceDb()
    if (!await claimUpdate(db, update.update_id)) return reply({ ok: true }) // Telegram retry
    try {
      await routeUpdate(token, update, {
        figures: FIGURES,
        store: new SupabaseSessionStore(db),
        topics: new SupabaseTopicStore(db),
        langs: new SupabaseLangStore(db),
        // Пробуем HTML-виджет; при INPUT_MEDIA_WIDGET_NOT_ALLOWED бот сам
        // переключается на нативную rich-карточку хода. Ход — только нотация.
        widgets: true,
      })
    } catch (e) {
      await releaseUpdate(db, update.update_id) // allow a clean retry
      throw e
    }
    return reply({ ok: true })
  } catch (e) {
    console.error('telegram-webhook failed', e instanceof Error ? e.message : String(e))
    return reply({ error: 'Internal error' }, 500)
  }
})
