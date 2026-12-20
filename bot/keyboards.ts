// ── Inline-клавиатуры бота ───────────────────────────────────────────────────
// Назначение: единственное место, где собирается reply_markup. Чистые функции
// без сети — поэтому тестируются как обычные данные.
// Канон: callback_data ≤ 64 Б, префикс «a:» (action), чтобы не путать с текстом.
// Цвета кнопок — Bot API 9.4: primary (stow-blue), success (green-stow),
// danger (fairplay). Оранжевого в палитре нет.

import { isLang, t, type Lang } from './i18n.ts'

export type ButtonStyle = 'primary' | 'success' | 'danger'

export interface InlineButton {
  text: string
  callback_data?: string
  url?: string
  /** Telegram Mini App: открывает WebApp по URL (только приватный чат). */
  web_app?: { url: string }
  style?: ButtonStyle
}

export interface InlineKeyboard {
  inline_keyboard: InlineButton[][]
}

/** Канал PuzzleStow. Меняется здесь — других мест нет. */
export const CHANNEL_URL = 'https://t.me/puzzlestow'
/** Привязанная группа обсуждения канала (создана 2026-12-05). */
export const CHAT_URL = 'https://t.me/puzzlestow_chat'
/** Бот: основа для deep links из канала (?start=daily_1 и т.п.). */
export const BOT_URL = 'https://t.me/puzzlestow_bot'
/** Ссылка на тему в личке бота: открывает именно нужный message_thread_id. */
export const BOT_TOPIC_URL = 'https://t.me/puzzlestow_bot/'
/** Сайт PuzzleStow (канонический хост — www; apex отдаёт 301). */
export const SITE_URL = 'https://www.puzzlestow.com'
/** Mini App PvP: страница сайта, открываемая кнопкой web_app. */
export const PVP_APP_URL = `${SITE_URL}/tg-pvp`
/** Бот передаёт явный /lang и код приглашения через URL Mini App. */
export function pvpAppUrl(lang: Lang, code?: string): string {
  const url = new URL(PVP_APP_URL)
  url.searchParams.set('lang', lang === 'be' ? 'by' : lang)
  if (code) url.searchParams.set('startapp', code)
  return url.toString()
}

const PVP_INVITE_RE = /^\/(?:start|startapp)\s+([A-Z0-9]{4,12})$/i
const PVP_RESERVED = new Set(['rules', 'play', 'pvp', 'help', 'lang', 'resume', 'status', 'cargo', 'notation', 'review', 'stop'])

/** Клиент без Mini App доставляет startapp как /start CODE — разбираем и его. */
export function parsePvpInvite(raw: string): string | null {
  const match = PVP_INVITE_RE.exec(raw.trim())
  if (!match) return null
  const code = match[1].toUpperCase()
  if (PVP_RESERVED.has(code.toLowerCase())) return null
  return code
}

/** Данные кнопок. Один источник для сборки и для разбора нажатий. */
export const CB = {
  play: 'a:play',
  again: 'a:again',
  review: 'a:review',
  resume: 'a:resume',
  restart: 'a:restart',
  rules: 'a:rules',
  notation: 'a:notation',
  cargo: 'a:cargo',
  status: 'a:status',
  fairYes: 'a:fp:1',
  fairNo: 'a:fp:0',
  langOpen: 'a:lang',
  langPrefix: 'a:lg:',
  orderPrefix: 'a:o:',
  /** Inline-фолбэк, когда Bot API запретил виджет (INPUT_MEDIA_WIDGET_NOT_ALLOWED). */
  fbRowPrefix: 'a:fr:',
  fbColPrefix: 'a:fc:',
  fbRotPrefix: 'a:fq:',
  fbBack: 'a:fb',
  /** Игра из канала: переносим deep-link в сессию через callback_data. */
  playSourcePrefix: 'a:ps:',
} as const

/** Незакрытая партия: не тупик, а выбор — продолжить или начать заново. */
export function activeGameKeyboard(lang: Lang): InlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: t(lang, 'btnResume'), callback_data: CB.resume, style: 'primary' },
        { text: t(lang, 'btnRestart'), callback_data: CB.restart },
      ],
    ],
  }
}

/** Язык: RU / BY / EN, текущий помечен точкой. */
export function langKeyboard(current: Lang): InlineKeyboard {
  const langs: Lang[] = ['ru', 'be', 'en']
  const labels: Record<Lang, string> = { ru: 'langRu', be: 'langBe', en: 'langEn' }
  return {
    inline_keyboard: [langs.map((lang) => ({
      text: lang === current ? `• ${t(current, labels[lang])}` : t(current, labels[lang]),
      callback_data: `${CB.langPrefix}${lang}`,
      ...(lang === current ? { style: 'primary' as const } : {}),
    }))],
  }
}

/**
 * Клавиатура чата обсуждения: только URL. callback_data из группы уйдёт в
 * общий роутер и попытается управлять несуществующей игровой сессией.
 */
export function chatKeyboard(lang: Lang): InlineKeyboard {
  return {
    inline_keyboard: [
      [{ text: t(lang, 'chatPlay'), url: BOT_URL, style: 'primary' as const }],
      [
        { text: t(lang, 'btnChannel'), url: CHANNEL_URL },
        { text: t(lang, 'chatRulesBot'), url: `${BOT_URL}?start=rules` },
      ],
    ],
  }
}

/** Главное меню: одна главная кнопка, PvP, справка и канал. */
export function menuKeyboard(lang: Lang, gameTopicId?: number): InlineKeyboard {
  const keyboard: InlineKeyboard = {
    inline_keyboard: [
      [{ text: t(lang, 'btnPlay'), callback_data: CB.play, style: 'primary' }],
      [{ text: t(lang, 'btnPvp'), web_app: { url: pvpAppUrl(lang) } }],
      [
        { text: t(lang, 'btnHow'), callback_data: CB.rules },
        { text: t(lang, 'btnChannel'), url: CHANNEL_URL },
      ],
      [{ text: t(lang, 'btnLang'), callback_data: CB.langOpen }],
    ],
  }
  // Темы могут быть скрыты клиентом: тогда /start приходит без thread_id и
  // ответ уходит в General. Кнопка явно открывает тему «Партия».
  if (gameTopicId != null) {
    keyboard.inline_keyboard.push([{ text: t(lang, 'btnOpenTopic'), url: `${BOT_TOPIC_URL}${gameTopicId}` }])
  }
  return keyboard
}

/**
 * Заказ груза: все 27 позиций, 5 в ряд — сетка не прыгает.
 * Отгруженные помечены «·», нажатие объясняет причину отказа.
 */
export function orderKeyboard(available: ReadonlySet<number>, total = 27): InlineKeyboard {
  const rows: InlineButton[][] = []
  let row: InlineButton[] = []
  for (let id = 1; id <= total; id++) {
    const label = String(id).padStart(2, '0')
    row.push({
      text: available.has(id) ? label : `·${label}`,
      callback_data: `${CB.orderPrefix}${id}`,
    })
    if (row.length === 5) {
      rows.push(row)
      row = []
    }
  }
  if (row.length > 0) rows.push(row)
  return { inline_keyboard: rows }
}

/** Fair play: разрешение и вето, цвет — по смыслу решения. */
export function fairPlayKeyboard(lang: Lang): InlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: t(lang, 'btnAllow'), callback_data: CB.fairYes, style: 'success' },
        { text: t(lang, 'btnVeto'), callback_data: CB.fairNo, style: 'danger' },
      ],
    ],
  }
}

/** Переход в игровую тему из «Задачи дня» или «Разборов». */
export function gameTopicKeyboard(lang: Lang, threadId: number): InlineKeyboard {
  return {
    inline_keyboard: [[{
      text: t(lang, 'btnOpenTopic'),
      url: `${BOT_TOPIC_URL}${threadId}`,
      style: 'primary',
    }]],
  }
}

/** Ответ на deep link из канала: исход игры сохраняется в сессии. */
export function channelSourceKeyboard(lang: Lang, source: string): InlineKeyboard {
  return {
    inline_keyboard: [[{
      text: t(lang, 'btnPlay'),
      callback_data: `${CB.playSourcePrefix}${source}`,
      style: 'primary',
    }]],
  }
}

/** Состояние inline-выбора клетки: ряд A–K и ориентация фигуры. */
export interface PlacementKeyboardState {
  rows: number
  row: number | null
  q: number
}

/** r=0 — верхняя строка K, r=rows-1 — нижняя A (вход A0). */
export function rowLabel(rows: number, r: number): string {
  return String.fromCharCode(65 + rows - 1 - r)
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/**
 * Клавиатура во время размещения. Прод использует компактный вариант без
 * `state`: ход пишется строгой нотацией, кнопки — только справка. Вариант
 * с `state` (ряд → колонка + поворот) оставлен неактивным запасом B4.
 * Пас намеренно остаётся текстовым: случайный тап не должен завершать партию.
 */
export function placeKeyboard(lang: Lang, state?: PlacementKeyboardState | null): InlineKeyboard {
  const base: InlineButton[][] = [[
    { text: t(lang, 'btnCargo'), callback_data: CB.cargo },
    { text: t(lang, 'btnNotation'), callback_data: CB.notation },
    { text: t(lang, 'btnRules'), callback_data: CB.rules },
  ]]
  if (!state) return { inline_keyboard: base }

  const rotate: InlineButton[] = [0, 1, 2, 3].map((q) => ({
    text: q === state.q ? `•${q * 90}°` : `${q * 90}°`,
    callback_data: `${CB.fbRotPrefix}${q}`,
  }))
  if (state.row == null) {
    const rows: InlineButton[] = Array.from({ length: state.rows }, (_, r) => ({
      text: rowLabel(state.rows, r),
      callback_data: `${CB.fbRowPrefix}${r}`,
    }))
    return { inline_keyboard: [[{ text: t(lang, 'fbSelectRow'), callback_data: CB.fbBack }], ...chunk(rows, 6), rotate, ...base] }
  }

  const cols: InlineButton[] = Array.from({ length: 15 }, (_, c) => ({
    text: String(c),
    callback_data: `${CB.fbColPrefix}${c}`,
  }))
  return {
    inline_keyboard: [
      [{ text: `${rowLabel(state.rows, state.row)} · ${t(lang, 'fbSelectCol')}`, callback_data: CB.fbBack, style: 'primary' }],
      ...chunk(cols, 8),
      rotate,
      ...base,
    ],
  }
}

/**
 * Финал: разбор, реванш и канал. «Разбор» собирает файл партии из двух
 * канонических записей (bot/review.ts) и отправляет его в тему «Разборы».
 */
export function finalKeyboard(lang: Lang): InlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: t(lang, 'btnReview'), callback_data: CB.review },
        { text: t(lang, 'btnAgain'), callback_data: CB.again, style: 'primary' },
      ],
      [{ text: t(lang, 'btnChannel'), url: CHANNEL_URL }],
    ],
  }
}

/** Подпись к файлу разбора: кнопка ведёт на сайт, где файл открывается в Practice. */
export function reviewKeyboard(lang: Lang): InlineKeyboard {
  return {
    inline_keyboard: [[{
      text: t(lang, 'btnOpenSite'),
      url: SITE_URL,
      style: 'primary',
    }]],
  }
}

/** PvP: кнопка Mini App (web_app), отдельного сообщения-приглашения. */
export function pvpKeyboard(lang: Lang): InlineKeyboard {
  return {
    inline_keyboard: [[{
      text: t(lang, 'btnPvp'),
      web_app: { url: pvpAppUrl(lang) },
      style: 'primary',
    }]],
  }
}

/** Приглашение: та же Mini App, но с кодом и языком пригласившего. */
export function pvpInviteKeyboard(lang: Lang, code: string): InlineKeyboard {
  return {
    inline_keyboard: [[{
      text: t(lang, 'btnPvp'),
      web_app: { url: pvpAppUrl(lang, code) },
      style: 'primary',
    }]],
  }
}

/** Переход из темы «Партия» в тему «Разборы», куда лёг файл разбора. */
export function reviewTopicKeyboard(lang: Lang, threadId: number): InlineKeyboard {
  return {
    inline_keyboard: [[{
      text: t(lang, 'btnOpenReviewTopic'),
      url: `${BOT_TOPIC_URL}${threadId}`,
    }]],
  }
}

export type CallbackAction =
  | { kind: 'play'; source?: string }
  | { kind: 'again' }
  | { kind: 'review' }
  | { kind: 'resume' }
  | { kind: 'restart' }
  | { kind: 'rules' }
  | { kind: 'notation' }
  | { kind: 'cargo' }
  | { kind: 'status' }
  | { kind: 'langOpen' }
  | { kind: 'langSet'; lang: Lang }
  | { kind: 'fair'; approve: boolean }
  | { kind: 'order'; figureId: number }
  | { kind: 'fbRow'; row: number }
  | { kind: 'fbCol'; col: number }
  | { kind: 'fbRot'; q: number }
  | { kind: 'fbBack' }
  | { kind: 'unknown' }

/** Разбор callback_data. Предусловия: строка из кнопки этого модуля. */
export function parseCallback(data: string | undefined): CallbackAction {
  if (!data) return { kind: 'unknown' }
  if (data === CB.play) return { kind: 'play' }
  if (data === CB.again) return { kind: 'again' }
  if (data === CB.review) return { kind: 'review' }
  if (data === CB.resume) return { kind: 'resume' }
  if (data === CB.restart) return { kind: 'restart' }
  if (data === CB.rules) return { kind: 'rules' }
  if (data === CB.notation) return { kind: 'notation' }
  if (data === CB.cargo) return { kind: 'cargo' }
  if (data === CB.status) return { kind: 'status' }
  if (data === CB.langOpen) return { kind: 'langOpen' }
  if (data.startsWith(CB.langPrefix)) {
    const lang = data.slice(CB.langPrefix.length)
    if (isLang(lang)) return { kind: 'langSet', lang }
  }
  if (data === CB.fairYes) return { kind: 'fair', approve: true }
  if (data === CB.fairNo) return { kind: 'fair', approve: false }
  if (data.startsWith(CB.playSourcePrefix)) {
    const source = data.slice(CB.playSourcePrefix.length)
    // Источник приходит только от бота; длина и формат — грубая защита от мусора.
    if (/^(daily|review|fig)_\d{1,6}$/.test(source)) return { kind: 'play', source }
  }
  if (data.startsWith(CB.orderPrefix)) {
    const id = Number.parseInt(data.slice(CB.orderPrefix.length), 10)
    if (Number.isInteger(id) && id >= 1 && id <= 27) return { kind: 'order', figureId: id }
  }
  if (data === CB.fbBack) return { kind: 'fbBack' }
  if (data.startsWith(CB.fbRowPrefix)) {
    const row = Number.parseInt(data.slice(CB.fbRowPrefix.length), 10)
    if (Number.isInteger(row) && row >= 0 && row <= 10) return { kind: 'fbRow', row }
  }
  if (data.startsWith(CB.fbColPrefix)) {
    const col = Number.parseInt(data.slice(CB.fbColPrefix.length), 10)
    if (Number.isInteger(col) && col >= 0 && col < 15) return { kind: 'fbCol', col }
  }
  if (data.startsWith(CB.fbRotPrefix)) {
    const q = Number.parseInt(data.slice(CB.fbRotPrefix.length), 10)
    if (Number.isInteger(q) && q >= 0 && q <= 3) return { kind: 'fbRot', q }
  }
  return { kind: 'unknown' }
}
