// PuzzleStow — публикация первых постов канала @puzzlestow (фаза A4).
//
// Запуск из корня репозитория:
//   node --experimental-transform-types tools/telegram/publish_channel.ts
//   node --experimental-transform-types tools/telegram/publish_channel.ts --send
//   node --experimental-transform-types tools/telegram/publish_channel.ts --send --lang be --chat @puzzlestow_game
//
// По умолчанию — dry run: посты печатаются, в Telegram ничего не уходит.
// --send включает отправку; бот должен быть администратором канала.
// Токен берётся из BOT_TOKEN или .env.local и НИКОГДА не печатается.
// Между постами — пауза >1 с: лимит Bot API для одного чата.

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getChatMember, getMe, sendMessage } from '../../bot/api.ts'
import { initialPosts } from '../../bot/channel.ts'
import { loadFigures } from '../../bot/figures.ts'
import { pickLang, type Lang } from '../../bot/i18n.ts'

function readToken(): string {
  if (process.env.BOT_TOKEN) return process.env.BOT_TOKEN
  const raw = readFileSync(resolve('.env.local'), 'utf8')
  const line = raw.split(/\r?\n/).find((s) => /^\s*BOT_TOKEN\s*=/.test(s))
  const token = line?.replace(/^\s*BOT_TOKEN\s*=\s*/, '').trim().replace(/^['"]|['"]$/g, '')
  if (!token) throw new Error('BOT_TOKEN is missing in environment or .env.local')
  return token
}

function arg(name: string): string | null {
  const i = process.argv.indexOf(name)
  return i >= 0 ? (process.argv[i + 1] ?? null) : null
}

async function main(): Promise<void> {
  const lang: Lang = arg('--lang') ? (pickLang(arg('--lang')!) as Lang) : 'ru'
  const chat = arg('--chat') ?? '@puzzlestow'
  const send = process.argv.includes('--send')
  const posts = initialPosts(loadFigures(), lang)

  if (!send) {
    console.log(`DRY RUN · lang=${lang} · chat=${chat} · posts=${posts.length}`)
    for (const post of posts) {
      console.log(`\n--- ${post.kind} · ${post.deepLink} ---\n${post.text}`)
      for (const row of post.keyboard.inline_keyboard) {
        for (const button of row) console.log(`[${button.text}] ${button.url}`)
      }
    }
    console.log('\nNo messages sent. Add --send to publish.')
    return
  }

  const token = readToken()

  // Предполётная проверка: Bot API отвечает "not a member" только на первой
  // отправке. Проверяем заранее, чтобы не оставлять полуопубликованный набор.
  const me = await getMe(token)
  if (!me.ok || me.data?.id == null) throw new Error(`getMe failed: ${me.error ?? 'no bot id'}`)
  const member = await getChatMember(token, chat, me.data.id)
  if (!member.ok || member.data?.status === 'left' || member.data?.status === 'kicked') {
    throw new Error(
      `Bot @puzzlestow_bot is not a member of ${chat}. Add it as administrator with "Post Messages" right, then rerun.`,
    )
  }
  if (member.data?.status !== 'administrator' || member.data.can_post_messages === false) {
    throw new Error(`Bot has no posting right in ${chat}. Grant "Post Messages" to @puzzlestow_bot.`)
  }

  for (const [index, post] of posts.entries()) {
    const result = await sendMessage(token, chat, post.text, post.keyboard)
    if (!result.ok) throw new Error(`${post.kind}: ${result.error ?? 'send failed'}`)
    console.log(`sent ${index + 1}/${posts.length}: ${post.kind}`)
    if (index < posts.length - 1) await new Promise((r) => setTimeout(r, 1200))
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
