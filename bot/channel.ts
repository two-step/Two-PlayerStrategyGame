// ── Посты канала PuzzleStow (фаза A4) ────────────────────────────────────────
// Назначение: три формата постов — задача дня, разбор, фигура недели — и
// deep links в бота. Чистые функции: никакой сети, никакой записи в channel.
// Канон: всё CONTENT берётся из геометрии otgruzka_figures.json и правил
// 44a–h; новые правила и «стратегии» здесь не изобретаются.
// Ориентация фигур — локальная, [row, col] от угла фигуры; в контейнере
// A внизу, K наверху, вход A0 (см. render.ts).

import { getOrientations, type FigureDef } from '../src/engine/rules.ts'
import { cellsWord, t, type Lang } from './i18n.ts'
import { BOT_URL, CHAT_URL } from './keyboards.ts'
import { renderFigureShape } from './render.ts'

export type PostKind = 'daily' | 'review' | 'figure'

export interface StartPayload {
  kind: PostKind
  id: number
}

export interface ChannelPost {
  kind: PostKind
  payload: StartPayload
  deepLink: string
  text: string
  /** Одна URL-кнопка: бот не может получить callback_query из канала. */
  keyboard: { inline_keyboard: { text: string; url: string }[][] }
}

/** Префиксы deep link из интерфейса бота §8: daily_ / review_ / fig_. */
function prefix(kind: PostKind): string {
  return kind === 'figure' ? 'fig' : kind
}

export function formatStartPayload(payload: StartPayload): string {
  return `${prefix(payload.kind)}_${payload.id}`
}

export function parseStartPayload(raw: string): StartPayload | null {
  const match = /^\/start\s+(daily|review|fig)_(\d{1,6})\b/i.exec(raw.trim())
  if (!match) return null
  const id = Number.parseInt(match[2], 10)
  if (!Number.isSafeInteger(id) || id < 1) return null
  const kind: PostKind = match[1].toLowerCase() === 'fig' ? 'figure' : (match[1].toLowerCase() as 'daily' | 'review')
  return { kind, id }
}

export function channelDeepLink(payload: StartPayload): string {
  return `${BOT_URL}?start=${formatStartPayload(payload)}`
}

function postKeyboard(lang: Lang, payload: StartPayload): ChannelPost['keyboard'] {
  return {
    inline_keyboard: [
      [{
        text: t(lang, 'channelOpenBot'),
        url: channelDeepLink(payload),
      }],
      [{
        text: t(lang, 'channelDiscuss'),
        url: CHAT_URL,
      }],
    ],
  }
}

function makePost(lang: Lang, payload: StartPayload, text: string): ChannelPost {
  return { kind: payload.kind, payload, deepLink: channelDeepLink(payload), text, keyboard: postKeyboard(lang, payload) }
}

/** Задача дня: число клеток фигуры — факт из канонической геометрии. */
export function dailyPost(day: number, figures: readonly FigureDef[], lang: Lang): ChannelPost {
  const payload: StartPayload = { kind: 'daily', id: day }
  const fig = figures[(day - 1) % figures.length]
  if (!fig) throw new Error(`no canonical figures for daily post ${day}`)
  const size = fig.size
  const variants = [Math.max(1, size - 1), size, Math.min(7, size + 1)].filter((v, i, a) => a.indexOf(v) === i)
  return makePost(lang, payload, t(lang, 'channelDaily', {
    day,
    id: String(fig.id).padStart(2, '0'),
    shape: renderFigureShape(fig).join('\n'),
    variants: variants.join(' / '),
  }))
}

/** Разбор: одна формулировка канона 44a–h. Пять карточек, id = номер правила. */
const REVIEW_KEYS = [
  'reviewSupport',
  'reviewOverhang',
  'reviewFairPlay',
  'reviewScore',
  'reviewExit',
] as const

export function reviewPost(id: number, lang: Lang): ChannelPost {
  const key = REVIEW_KEYS[id - 1]
  if (!key) throw new Error(`unknown review card ${id}`)
  const payload: StartPayload = { kind: 'review', id }
  return makePost(lang, payload, t(lang, 'channelReview', { id, rule: t(lang, key) }))
}

/** Фигура недели: геометрия и число уникальных поворотов — без «стратегий». */
export function figurePost(figureId: number, figures: readonly FigureDef[], lang: Lang): ChannelPost {
  const fig = figures.find((f) => f.id === figureId)
  if (!fig) throw new Error(`unknown figure ${figureId}`)
  const payload: StartPayload = { kind: 'figure', id: figureId }
  return makePost(lang, payload, t(lang, 'channelFigure', {
    id: String(fig.id).padStart(2, '0'),
    shape: renderFigureShape(fig).join('\n'),
    size: fig.size,
    dots: fig.dots.length,
    orientations: getOrientations(fig.cells).length,
  }))
}

/** Первые шесть постов фазы A: по два каждого формата, порядок равномерный. */
export function initialPosts(figures: readonly FigureDef[], lang: Lang): ChannelPost[] {
  return [
    dailyPost(1, figures, lang),
    reviewPost(1, lang),
    figurePost(7, figures, lang),
    dailyPost(2, figures, lang),
    reviewPost(2, lang),
    figurePost(16, figures, lang),
  ]
}

/** Ответ бота на deep link из канала; правильный ответ — из той же геометрии. */
export function payloadAnswer(payload: StartPayload, figures: readonly FigureDef[], lang: Lang): string {
  if (payload.kind === 'daily') {
    const fig = figures[(payload.id - 1) % figures.length]
    return fig
      ? t(lang, 'dailyAnswer', { id: String(fig.id).padStart(2, '0'), size: fig.size, cells: cellsWord(lang, fig.size) })
      : t(lang, 'noSession')
  }
  if (payload.kind === 'figure') {
    const fig = figures.find((f) => f.id === payload.id)
    return fig
      ? t(lang, 'figureAnswer', { id: String(fig.id).padStart(2, '0'), size: fig.size, dots: fig.dots.length })
      : t(lang, 'noSession')
  }
  const key = REVIEW_KEYS[payload.id - 1]
  return key ? t(lang, 'reviewAnswer', { rule: t(lang, key) }) : t(lang, 'noSession')
}
