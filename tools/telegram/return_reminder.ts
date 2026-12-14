// PuzzleStow — UC-PR-09: one return message after a 48-hour pause.
//
// Dry run (default, no Telegram traffic):
//   node --experimental-transform-types tools/telegram/return_reminder.ts
// Send:
//   node --experimental-transform-types tools/telegram/return_reminder.ts --send
//
// Reads every serialized BotSession from public.tg_bot_sessions, selects the
// sessions whose current question has been waiting 48–72 h, and sends at most
// one short message per awaiting streak. The game is not changed: awaitingSince
// is cleared by the bot only when the player's next move is accepted.
//
// Secrets come from the environment or .env.local and are never printed:
// BOT_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { sendMessage } from '../../bot/api.ts'
import { selectReturnReminders } from '../../bot/reminder.ts'
import { deserializeSession } from '../../bot/sessionStore.ts'

function readEnv(...names: string[]): string {
  for (const name of names) {
    if (process.env[name]) return process.env[name] as string
    const raw = readFileSync(resolve('.env.local'), 'utf8')
    const line = raw.split(/\r?\n/).find((s) => new RegExp(`^\\s*${name}\\s*=`).test(s))
    const value = line?.replace(new RegExp(`^\\s*${name}\\s*=\\s*`), '').trim().replace(/^['"]|['"]$/g, '')
    if (value) return value
  }
  throw new Error(`${names.join(' / ')} is missing in environment or .env.local`)
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

async function main(): Promise<void> {
  const send = process.argv.includes('--send')
  const url = readEnv('SUPABASE_URL', 'VITE_SUPABASE_URL')
  const serviceKey = readEnv('SUPABASE_SERVICE_ROLE_KEY')
  const db = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data, error } = await db.from('tg_bot_sessions').select('chat_id,state')
  if (error) throw new Error(`Could not read bot sessions: ${error.message}`)

  const sessions = (data ?? [])
    .map((row) => deserializeSession((row as { state?: unknown }).state))
    .filter((session): session is NonNullable<typeof session> => session !== null)
  const reminders = selectReturnReminders(sessions)

  if (!send || reminders.length === 0) {
    process.stdout.write(`${JSON.stringify(reminders, null, 2)}\n`)
    process.stdout.write(`${reminders.length} reminder(s)${send ? ' sent' : ' selected (dry run)'}\n`)
    return
  }

  const token = readEnv('BOT_TOKEN')
  let sent = 0
  let failed = 0
  for (const reminder of reminders) {
    const result = await sendMessage(token, reminder.chatId, reminder.text)
    if (result.ok) sent += 1
    else {
      failed += 1
      process.stderr.write(`chat ${reminder.chatId}: ${result.error ?? 'send failed'}\n`)
    }
    await sleep(1100) // Bot API: not more than one message per second per chat.
  }
  process.stdout.write(`Sent ${sent}, failed ${failed}\n`)
  if (failed > 0) process.exitCode = 1
}

await main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
})
