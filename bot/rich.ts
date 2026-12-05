// ── Rich-карточка финала (Bot API 10.1) ──────────────────────────────────────
// Назначение: один источник для нативного rich-сообщения и его текстового
// фолбэка. Правила, движок и matchlog не меняются — только форма отчёта.
// Предусловия: rich_message состоит только из блоков (без медиа и сети).
// Постусловия: карточка всегда содержит те же числа, что и fallback; старые
// клиенты получают полный текст через sendMessage при отказе sendRichMessage.

import { resultKey, type BotSession } from './game.ts'
import { t, type Lang } from './i18n.ts'
import type { MatchRecord } from '../src/lib/matchlog/types.ts'

export type RichText = string | RichText[]

export interface RichTableCell {
  text: RichText
  is_header?: true
  align: 'left' | 'center' | 'right'
  valign: 'top' | 'middle' | 'bottom'
}

export interface RichTableBlock {
  type: 'table'
  cells: RichTableCell[][]
  is_bordered?: true
  is_striped?: true
  is_compact?: true
}

export type RichBlock =
  | { type: 'heading'; text: RichText; size: number }
  | { type: 'paragraph'; text: RichText }
  | { type: 'divider' }
  | { type: 'footer'; text: RichText }
  | RichTableBlock

export interface InputRichMessage {
  blocks: RichBlock[]
}

export interface FinalMetrics {
  closedYou: number
  closedOpp: number
  stowedYou: number
  stowedOpp: number
  movesYou: number
  movesOpp: number
  avgResponseMs: number | null
}

export interface FinalCard {
  rich_message: InputRichMessage
  fallback: string
  metrics: FinalMetrics
}

const CARGO_SET = 27

/** Число принятых ходов в собственном контейнере. */
function moveCount(record: MatchRecord | null): number {
  return record?.moves.length ?? 0
}

/**
 * Среднее время ответа игрока только по его собственным ходам.
 * Ходы бота имеют responseMs=0 и в среднее не идут; нули без отметки запроса
 * тоже отбрасываются, чтобы не выдавать «0 с» за реальное время.
 */
function averageResponseMs(record: MatchRecord | null): number | null {
  const values = (record?.moves ?? [])
    .map((move) => move.timing.responseMs)
    .filter((ms) => Number.isFinite(ms) && ms > 0)
  if (values.length === 0) return null
  return Math.round(values.reduce((sum, ms) => sum + ms, 0) / values.length)
}

/** Человекочитаемое время: миллисекунды до 1 с, дальше секунды с одним знаком. */
export function formatResponse(ms: number | null, lang: Lang): string {
  if (ms === null) return t(lang, 'finalNoAvg')
  if (ms < 1000) return t(lang, 'finalMs', { value: Math.round(ms) })
  return t(lang, 'finalSeconds', { value: (ms / 1000).toFixed(1) })
}

function cell(text: string, header = false, align: RichTableCell['align'] = 'left'): RichTableCell {
  return { text, ...(header ? { is_header: true as const } : {}), align, valign: 'middle' }
}

/**
 * Собрать финальную карточку. Один вызов даёт и нативный rich-блок, и полный
 * текстовый дубль — старые клиенты видят те же показатели.
 */
export function finalCard(session: BotSession, lang: Lang = session.lang): FinalCard {
  const metrics: FinalMetrics = {
    closedYou: session.you.score,
    closedOpp: session.opp.score,
    stowedYou: CARGO_SET - session.you.available.size,
    stowedOpp: CARGO_SET - session.opp.available.size,
    movesYou: moveCount(session.matches.self),
    movesOpp: moveCount(session.matches.opponent),
    avgResponseMs: averageResponseMs(session.matches.self),
  }
  const avg = formatResponse(metrics.avgResponseMs, lang)
  const result = t(lang, resultKey(session.winner))

  const rows: RichTableCell[][] = [
    [cell(t(lang, 'finalMetric'), true), cell(t(lang, 'finalYou'), true, 'center'), cell(t(lang, 'finalBot'), true, 'center')],
    [cell(t(lang, 'finalRows')), cell(String(metrics.closedYou), false, 'center'), cell(String(metrics.closedOpp), false, 'center')],
    [cell(t(lang, 'finalStowed')), cell(String(metrics.stowedYou), false, 'center'), cell(String(metrics.stowedOpp), false, 'center')],
    [cell(t(lang, 'finalMoves')), cell(String(metrics.movesYou), false, 'center'), cell(String(metrics.movesOpp), false, 'center')],
    [cell(t(lang, 'finalAvg')), cell(avg, false, 'center'), cell(t(lang, 'finalNoAvg'), false, 'center')],
  ]

  const rich_message: InputRichMessage = {
    blocks: [
      { type: 'heading', text: t(lang, 'finalHead', { result, ys: metrics.closedYou, os: metrics.closedOpp }), size: 3 },
      {
        type: 'table',
        cells: rows,
        is_bordered: true,
        is_striped: true,
        is_compact: true,
      },
      { type: 'footer', text: t(lang, 'finalCaption') },
    ],
  }

  const fallback =
    t(lang, 'gameEnd', {
      result,
      ys: metrics.closedYou,
      os: metrics.closedOpp,
      yRem: session.you.available.size,
      oRem: session.opp.available.size,
    }) +
    '\n' +
    t(lang, 'finalFallbackAvg', { value: avg })

  return { rich_message, fallback, metrics }
}
