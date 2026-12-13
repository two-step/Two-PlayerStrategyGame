// ── Картинка поста канала: геометрия вместо ASCII в тексте ───────────────────
// Назначение: один PNG на пост — задача дня, разбор или фигура недели. Раньше
// геометрия шла моноширинным блоком внутри текста (`renderFigureShape`), и пост
// выглядел из другой эпохи, чем PNG-карточки бота. Здесь та же сетка и тот же
// атлас Inter / JetBrains Mono, что в `bot/art.ts`, поэтому канал и бот
// читаются как один продукт.
// Канон: форма фигуры — только из `otgruzka_figures.json`; никаких «стратегий»
// и подсказок решения в картинке нет.

import { getOrientations, type FigureDef } from '../src/engine/rules.ts'
import { C, PixelCanvas, drawFigure, figureBounds, wrapText } from './art.ts'
import { reviewKey, type StartPayload } from './channel.ts'
import { t, type Lang } from './i18n.ts'

const WIDTH = 760
const HEIGHT = 520
const MARGIN = 28
const HEAD = 88
const PANEL_H = 356
const PANEL_Y = HEAD

function title(payload: StartPayload, lang: Lang): string {
  if (payload.kind === 'daily') return t(lang, 'channelDailyTitle', { day: payload.id })
  if (payload.kind === 'figure') return t(lang, 'channelFigureTitle', { id: String(payload.id).padStart(2, '0') })
  return t(lang, 'channelReviewTitle', { id: payload.id })
}

function drawFrame(canvas: PixelCanvas): void {
  canvas.rect(MARGIN, PANEL_Y, WIDTH - MARGIN * 2, PANEL_H, C.panel)
  canvas.frame(MARGIN, PANEL_Y, WIDTH - MARGIN * 2, PANEL_H, C.grid, 1)
}

/** Задача дня: одна фигура крупно, с номером в клетке и обеими точками. */
function drawDaily(canvas: PixelCanvas, fig: FigureDef): void {
  const { width, height } = figureBounds(fig)
  const cell = Math.max(18, Math.min(120, Math.floor((WIDTH - MARGIN * 2 - 140) / width), Math.floor((PANEL_H - 90) / height)))
  const w = width * cell
  const h = height * cell
  drawFigure(
    canvas,
    fig,
    Math.floor((WIDTH - w) / 2),
    PANEL_Y + Math.floor((PANEL_H - h) / 2),
    cell,
    C.cyan,
    C.cyanSoft,
    { number: true },
  )
}

/** Фигура недели: геометрия плюс факты из канона — клетки, точки, повороты. */
function drawFigurePost(canvas: PixelCanvas, fig: FigureDef, lang: Lang): void {
  const { width, height } = figureBounds(fig)
  const cell = Math.max(14, Math.min(84, Math.floor((WIDTH - MARGIN * 2 - 140) / width), Math.floor((PANEL_H - 140) / height)))
  const w = width * cell
  const h = height * cell
  const top = PANEL_Y + 24
  drawFigure(
    canvas,
    fig,
    Math.floor((WIDTH - w) / 2),
    top + Math.floor((PANEL_H - 100 - h) / 2),
    cell,
    C.text,
    C.dim,
    { number: true },
  )
  const facts = t(lang, 'channelFigureFacts', {
    size: fig.size,
    dots: fig.dots.length,
    orientations: getOrientations(fig.cells).length,
  })
  canvas.textCenter(WIDTH / 2, PANEL_Y + PANEL_H - 52, facts, C.text, 'mono13')
}

/** Разбор: номер правила и одна формулировка канона, без геометрии. */
function drawReview(canvas: PixelCanvas, rule: string, id: number): void {
  const lines = wrapText(rule, WIDTH - MARGIN * 2 - 96, 'title18')
  const lineH = canvas.lineHeight('title18')
  const blockH = lines.length * lineH
  const top = PANEL_Y + Math.floor((PANEL_H - blockH) / 2)
  canvas.textCenter(MARGIN + 52, top + Math.floor(lineH / 2), String(id).padStart(2, '0'), C.cyan, 'mono34')
  lines.forEach((line, i) => {
    canvas.text(MARGIN + 96, top + i * lineH, line, C.deck, 'title18')
  })
}

/** PNG поста канала. Размер фиксирован, чтобы лента выглядела ровно. */
export function renderChannelImage(payload: StartPayload, figures: readonly FigureDef[], lang: Lang): Uint8Array {
  const canvas = new PixelCanvas(WIDTH, HEIGHT)
  canvas.text(MARGIN, 24, 'PuzzleStow', C.deck, 'head20')
  canvas.rect(MARGIN, 56, 44, 3, C.cyan)
  canvas.text(MARGIN + 60, 46, title(payload, lang), C.text, 'title18')
  drawFrame(canvas)

  if (payload.kind === 'daily') {
    const fig = figures[(payload.id - 1) % figures.length]
    if (!fig) throw new Error(`no canonical figure for daily post ${payload.id}`)
    drawDaily(canvas, fig)
  } else if (payload.kind === 'figure') {
    const fig = figures.find((f) => f.id === payload.id)
    if (!fig) throw new Error(`unknown figure ${payload.id}`)
    drawFigurePost(canvas, fig, lang)
  } else {
    drawReview(canvas, t(lang, reviewKey(payload.id)), payload.id)
  }

  canvas.text(MARGIN, HEIGHT - 24, '@puzzlestow_bot', C.dim, 'mono13')
  return canvas.png()
}
