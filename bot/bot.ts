// ── Точка входа текстового MVP-бота (пункт 34) ───────────────────────────────
// Назначение: долгий опрос getUpdates (без публичного вебхука — локальный MVP),
// маршрутизация в handlers. Детерминирован, без ИИ (канон проекта).
// Предусловия: BOT_TOKEN в окружении (.env.local через --env-file-if-exists).
// Постусловия: процесс крутится, пока не убит; сбои API — в лог, не наверх.

import pino from 'pino'
import { getMe, getUpdates } from './api.ts'
import { loadFigures } from './figures.ts'
import { routeUpdate } from './handlers.ts'
import { MemorySessionStore } from './sessionStore.ts'
import { MemoryTopicStore } from './topics.ts'

const logger = pino({ level: process.env.BOT_LOG_LEVEL ?? 'info' })
const POLL_TIMEOUT_SEC = 50
const ERROR_BACKOFF_MS = 3000

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Цикл опроса. Предусловия: токен валиден (проверено getMe). */
async function pollLoop(token: string): Promise<void> {
  const deps = {
    figures: loadFigures(),
    store: new MemorySessionStore(),
    topics: new MemoryTopicStore(),
    widgets: true,
  }
  let offset = 0
  for (;;) {
    const res = await getUpdates(token, offset, POLL_TIMEOUT_SEC)
    if (!res.ok || !res.data) {
      logger.warn({ error: res.error }, 'getUpdates failed')
      await sleep(ERROR_BACKOFF_MS)
      continue
    }
    for (const upd of res.data) {
      offset = Math.max(offset, upd.update_id + 1)
      try {
        await routeUpdate(token, upd, deps)
      } catch (e) {
        logger.error({ err: e instanceof Error ? e.message : String(e), update_id: upd.update_id }, 'routeUpdate failed')
      }
    }
  }
}

/** Старт: самопроверка токена через getMe, затем цикл. */
export async function main(): Promise<void> {
  const token = process.env.BOT_TOKEN
  if (!token) {
    logger.error('BOT_TOKEN is not set — add it to .env.local (never commit it)')
    process.exitCode = 1
    return
  }
  const me = await getMe(token)
  if (!me.ok || !me.data) {
    logger.error({ error: me.error }, 'getMe failed — check the token')
    process.exitCode = 1
    return
  }
  logger.info({ username: me.data.username }, 'bot up — long polling started')
  await pollLoop(token)
}

const isDirectRun = (process.argv[1] ?? '').endsWith('bot.ts')
if (isDirectRun) {
  main().catch((e) => {
    logger.fatal({ err: e instanceof Error ? e.message : String(e) }, 'fatal')
    process.exitCode = 1
  })
}
