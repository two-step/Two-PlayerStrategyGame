// PuzzleStow — публикация постов канала @puzzlestow картинками.
//
// Запуск из корня репозитория:
//   node --experimental-transform-types tools/telegram/publish_channel.ts
//   node --experimental-transform-types tools/telegram/publish_channel.ts --send
//   node --experimental-transform-types tools/telegram/publish_channel.ts --send --only daily_1,review_1
//   node --experimental-transform-types tools/telegram/publish_channel.ts --send --replace
//   node --experimental-transform-types tools/telegram/publish_channel.ts --send --delete 41,42
//
// По умолчанию — dry run: печатаются посты и размер картинок, в Telegram ничего
// не уходит. --send включает отправку; бот должен быть администратором канала
// с правом Post Messages.
//
// Реестр `.channel-posts.json` хранит message_id по ключу `<chat>/<payload>`:
//   * повторный запуск с --replace удаляет прошлый пост и публикует новый,
//     поэтому лента не наполняется дублями;
//   * без --replace уже опубликованный пост пропускается.
// --delete принимает номера сообщений и ссылки t.me/<channel>/<id> — так
// замещаются старые текстовые посты, которых нет в реестре.
//
// Токен берётся из BOT_TOKEN или .env.local и НИКОГДА не печатается.
// Между отправками — пауза >1 с: лимит Bot API для одного чата.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { deleteMessage, getChatMember, getMe, sendPhotoBytes } from '../../bot/api.ts'
import { initialPosts, type ChannelPost } from '../../bot/channel.ts'
import { renderChannelImage } from '../../bot/channelArt.ts'
import { loadFigures } from '../../bot/figures.ts'
import { pickLang, type Lang } from '../../bot/i18n.ts'

const REGISTRY = resolve('.channel-posts.json')

type Registry = Record<string, number>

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

/** `41`, `t.me/puzzlestow/41`, `https://t.me/puzzlestow/41` → 41. */
function parseMessageId(value: string): number | null {
  const tail = value.trim().split('/').pop() ?? ''
  const id = Number.parseInt(tail, 10)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

function readRegistry(): Registry {
  if (!existsSync(REGISTRY)) return {}
  try {
    const parsed = JSON.parse(readFileSync(REGISTRY, 'utf8')) as unknown
    return typeof parsed === 'object' && parsed !== null ? (parsed as Registry) : {}
  } catch {
    return {}
  }
}

function writeRegistry(registry: Registry): void {
  const sorted = Object.fromEntries(Object.entries(registry).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(REGISTRY, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8')
}

/** Ключ реестра: один и тот же пост в разных каналах — разные записи. */
function keyOf(chat: string, post: ChannelPost): string {
  return `${chat}/${post.payload.kind}_${post.payload.id}`
}

function selectPosts(posts: ChannelPost[], only: string | null): ChannelPost[] {
  if (!only) return posts
  const wanted = new Set(only.split(',').map((s) => s.trim()).filter(Boolean))
  const picked = posts.filter((post) => wanted.has(`${post.payload.kind}_${post.payload.id}`))
  if (picked.length !== wanted.size) {
    const known = posts.map((p) => `${p.payload.kind}_${p.payload.id}`)
    throw new Error(`--only has unknown posts. Known: ${known.join(', ')}`)
  }
  return picked
}

async function main(): Promise<void> {
  const lang: Lang = arg('--lang') ? (pickLang(arg('--lang')!) as Lang) : 'ru'
  const chat = arg('--chat') ?? '@puzzlestow'
  const send = process.argv.includes('--send')
  const replace = process.argv.includes('--replace')
  const figures = loadFigures()
  const posts = selectPosts(initialPosts(figures, lang), arg('--only'))
  const images = posts.map((post) => renderChannelImage(post.payload, figures, lang))
  const registry = readRegistry()
  const deleteIds = (arg('--delete') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      const id = parseMessageId(value)
      if (id == null) throw new Error(`--delete: cannot read message id from "${value}"`)
      return id
    })

  if (!send) {
    console.log(`DRY RUN · lang=${lang} · chat=${chat} · posts=${posts.length}`)
    posts.forEach((post, index) => {
      console.log(`\n--- ${keyOf(chat, post)} · ${post.deepLink} · png ${images[index].length} B ---`)
      console.log(post.text)
      for (const row of post.keyboard.inline_keyboard) {
        for (const button of row) console.log(`[${button.text}] ${button.url}`)
      }
      const known = registry[keyOf(chat, post)]
      if (known) console.log(replace ? `(replaces message ${known})` : `(already published as ${known} — skipped)`)
    })
    if (deleteIds.length) console.log(`\nWould delete: ${deleteIds.join(', ')}`)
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
  if ((replace || deleteIds.length > 0) && member.data.can_delete_messages === false) {
    throw new Error(`Bot cannot delete messages in ${chat}. Grant "Delete Messages" to @puzzlestow_bot.`)
  }

  for (const id of deleteIds) {
    const result = await deleteMessage(token, chat, id)
    if (!result.ok) console.warn(`delete ${id}: ${result.error ?? 'failed'} (continuing)`)
    else console.log(`deleted ${id}`)
    await pause()
  }

  for (const [index, post] of posts.entries()) {
    const key = keyOf(chat, post)
    const known = registry[key]
    if (known != null && !replace) {
      console.log(`skip ${key}: already published as ${known} (use --replace to republish)`)
      continue
    }
    if (known != null && replace) {
      const removed = await deleteMessage(token, chat, known)
      if (!removed.ok) console.warn(`delete ${known}: ${removed.error ?? 'failed'} (continuing)`)
      else console.log(`deleted ${known} (replacing ${key})`)
      delete registry[key]
      await pause()
    }
    const result = await sendPhotoBytes(token, chat, images[index], post.text, post.keyboard)
    if (!result.ok || result.data?.message_id == null) {
      throw new Error(`${key}: ${result.error ?? 'send failed'}`)
    }
    registry[key] = result.data.message_id
    writeRegistry(registry)
    console.log(`sent ${index + 1}/${posts.length}: ${key} → ${result.data.message_id}`)
    if (index < posts.length - 1) await pause()
  }
}

function pause(): Promise<void> {
  return new Promise((done) => setTimeout(done, 1200))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
