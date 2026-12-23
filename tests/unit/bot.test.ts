// ── Тесты текстового MVP-бота (пункт 34): чистые части без сети ─────────────
// Проверяются: нормализация фигур (канон точек), разговорный парсер хода,
// ориентация рендера контейнера (A низ / K верх), панель груза и smoke-ход
// сессии против детерминированного движка.

import { describe, expect, it } from 'vitest'
import { loadFigures } from '../../bot/figures.ts'
import { t, type Lang } from '../../bot/i18n.ts'
import { anchorPlacement, parseCell, parsePlacement, rotationIndex, suggestNotationFix } from '../../bot/parse.ts'
import { finalCard } from '../../bot/rich.ts'
import { renderCargoPanel, renderContainer } from '../../bot/render.ts'
import { routeUpdate } from '../../bot/handlers.ts'
import { decodeWidgetState } from '../../bot/widget.ts'
import { MemorySessionStore } from '../../bot/sessionStore.ts'
import { MemoryTopicStore } from '../../bot/topics.ts'
import {
  CB,
  CHANNEL_URL,
  PVP_APP_URL,
  activeGameKeyboard,
  fairPlayKeyboard,
  finalKeyboard,
  menuKeyboard,
  orderKeyboard,
  parseCallback,
  parsePvpInvite,
  pvpAppUrl,
  pvpInviteKeyboard,
  pvpKeyboard,
} from '../../bot/keyboards.ts'
import {
  BOT_ROWS,
  acceptPlayerOrder,
  applyBotPlacement,
  botPasses,
  botRequestsForYou,
  checkPlayerOrder,
  commitPlayerPlacement,
  createSession,
  enginePlaces,
  markAwaiting,
  playerPasses,
  playerPlaces,
  respondToBotFairPlay,
  resultKey,
  scoreOf,
  type BotSession,
} from '../../bot/game.ts'
import {
  COLS,
  cellKey,
  checkPlacement,
  formatNotation,
  getOrientations,
  inBounds,
  rotateCW,
  type Cells,
  type FigureDef,
} from '../../src/engine/rules.ts'
import type { OpponentEngine } from '../../src/engine/opponentEngine.ts'
import { verify } from '../../src/lib/matchlog/core.ts'

/** Bot API: обычный JSON и multipart с PNG приходят в один и тот же fetch-мок. */
function readBody(init?: RequestInit): Record<string, unknown> {
  const raw = init?.body
  if (!raw) return {}
  if (typeof raw === 'string') return JSON.parse(raw) as Record<string, unknown>
  if (raw instanceof FormData) {
    return Object.fromEntries(
      [...raw.entries()].map(([key, value]) => [
        key,
        value instanceof Blob ? `blob:${value.size}` : value,
      ]),
    )
  }
  return {}
}

/**
 * Стабильная нотация для теста: симметричные фигуры (F13/F25 и др.) теряют часть
 * привязок точек при getOrientations, поэтому перебираем полную орбиту поворотов
 * и все допустимые позиции, а не только якорь в A0.
 */
function validNotationFor(fig: FigureDef, rows: number): string {
  const seen = new Set<string>()
  const shapeKey = (cells: Cells): string =>
    cells.map(([r, c]) => `${r},${c}`).sort().join('|')

  for (const rep of getOrientations(fig.cells)) {
    let cur = rep
    for (let k = 0; k < 4; k++) {
      const originDots = fig.dots.map((i) => cur[i])
      const signature = originDots.map(([r, c]) => `${r},${c}`).join('>')
      if (!seen.has(signature)) {
        seen.add(signature)
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < COLS; c++) {
            const [dr, dc] = originDots[0]
            const placed: Cells = cur.map(([cr, cc]) => [cr + r - dr, cc + c - dc])
            if (!inBounds(placed, rows)) continue
            const targets = originDots.map(([pr, pc]) => ({ r: pr + r - dr, c: pc + c - dc }))
            const notation = formatNotation(fig.id, targets, rows)
            const candidates = parsePlacement(notation, fig, rows)
            if (candidates.some((candidate) => shapeKey(candidate) === shapeKey(placed))) return notation
          }
        }
      }
      cur = rotateCW(cur)
    }
  }
  throw new Error(`no strict notation for F${fig.id}`)
}

describe('figures: otgruzka → FigureDef', () => {
  const figures = loadFigures()

  it('loads exactly 27 figures with ids 1..27', () => {
    expect(figures).toHaveLength(27)
    expect(figures.map((f) => f.id)).toEqual(Array.from({ length: 27 }, (_, i) => i + 1))
  })

  it('dot 1 is the LEFT dot of the original figure (canon Sergey 2026-11-18/19)', () => {
    for (const fig of figures) {
      expect(fig.dots.length).toBeGreaterThanOrEqual(1)
      for (let i = 1; i < fig.dots.length; i++) {
        const prev = fig.cells[fig.dots[i - 1]]
        const cur = fig.cells[fig.dots[i]]
        expect(cur[1]).toBeGreaterThanOrEqual(prev[1]) // столбцы не убывают
      }
    }
  })

  it('every dot index points at a real cell of the figure', () => {
    for (const fig of figures) {
      for (const idx of fig.dots) {
        expect(fig.cells[idx]).toBeDefined()
      }
    }
  })
})

describe('parse: strict notation only', () => {
  const figures = loadFigures()
  const domino = figures.find((f) => f.id === 2)! // F02, dots [0,1]
  const mono = figures.find((f) => f.id === 16)! // одноточечная

  it('rotationIndex legacy helper still maps 0/90/180/270', () => {
    expect(rotationIndex(0)).toBe(0)
    expect(rotationIndex(90)).toBe(1)
    expect(rotationIndex(180)).toBe(2)
    expect(rotationIndex(270)).toBe(3)
    expect(rotationIndex(45)).toBe(-1)
  })

  it('two points define the orientation, no rotation degrees needed', () => {
    const flat = parsePlacement('02B2C2', domino, BOT_ROWS)
    const turned = parsePlacement('02B2A2', domino, BOT_ROWS)
    expect(flat).toHaveLength(1)
    expect(turned).toHaveLength(1)
    expect(turned[0]).not.toEqual(flat[0])
  })

  it('free-form input is rejected — it used to silently pick rotation 0°', () => {
    expect(parsePlacement('2 в B2', domino, BOT_ROWS)).toEqual([])
    expect(parsePlacement('2 в B2 поворот 90', domino, BOT_ROWS)).toEqual([])
    expect(parsePlacement('02 в B2', domino, BOT_ROWS)).toEqual([])
  })

  it('figure id accepts one or two digits and row letters are case-insensitive', () => {
    const canonical = parsePlacement('02B2C2', domino, BOT_ROWS)
    expect(canonical).toHaveLength(1)
    expect(parsePlacement('2B2C2', domino, BOT_ROWS)).toEqual(canonical)
    expect(parsePlacement('02b2c2', domino, BOT_ROWS)).toEqual(canonical)
    expect(parsePlacement('2b2c2', domino, BOT_ROWS)).toEqual(canonical)
  })

  it('cyrillic row homoglyphs are accepted in strict notation («02В2С2» = 02B2C2)', () => {
    expect(parsePlacement('02В2С2', domino, BOT_ROWS)).toEqual(parsePlacement('02B2C2', domino, BOT_ROWS))
  })

  it('wrong figure id yields no candidates', () => {
    expect(parsePlacement('09B2C2', domino, BOT_ROWS)).toEqual([])
  })

  it('suggests a fix when row letters are swapped between the two points', () => {
    const fig24 = loadFigures().find((f) => f.id === 24)!
    expect(parsePlacement('24f10e12', fig24, BOT_ROWS)).toEqual([])
    expect(suggestNotationFix('24f10e12', fig24, BOT_ROWS)).toBe('24E10F12')
    expect(parsePlacement('24e10f12', fig24, BOT_ROWS)).toHaveLength(1)
    expect(suggestNotationFix('99f10e12', fig24, BOT_ROWS)).toBeNull()
  })

  it('single-dot figure uses one point: 16A0', () => {
    expect(parsePlacement('16A0', mono, BOT_ROWS)).toHaveLength(1)
  })

  it('parseCell bounds: A0 valid, L5 invalid', () => {
    expect(parseCell('A0', BOT_ROWS)).toEqual({ r: 10, c: 0 })
    expect(parseCell('L5', BOT_ROWS)).toBeNull()
  })
})

describe('render: container orientation (canon: A bottom, K top)', () => {
  it('renders K first and A last with entrance note', () => {
    const filled = new Set([cellKey(10, 0)]) // нижний ряд (A), колонка 0
    const text = renderContainer(filled, BOT_ROWS)
    const lines = text.split('\n')
    expect(lines[1].startsWith('K  ')).toBe(true)
    expect(lines[lines.length - 2].startsWith('A  ')).toBe(true)
    expect(lines[lines.length - 1]).toContain('A0')
    expect(lines[lines.length - 2].charAt(3)).toBe('▪') // первый столбец после "A  "
  })

  it('cargo panel keeps 27 ids and marks used ones', () => {
    const panel = renderCargoPanel(27, new Set([1, 27]))
    expect(panel).toContain('01▪')
    expect(panel).toContain('27▪')
    expect(panel).toContain('02·')
    expect(panel.split('\n')).toHaveLength(3)
  })

  it('cargo panel shows available figure shapes and omits used ones', () => {
    const figures = loadFigures()
    const panel = renderCargoPanel(27, new Set([1]), figures)
    expect(panel.startsWith('02 ')).toBe(true)
    expect(panel).not.toContain('01 ')
    expect(panel).toContain('▪')
    expect(panel).toContain('·')
    expect(panel.split('\n\n').length).toBeGreaterThan(1)
  })
})

describe('game: deterministic session smoke', () => {
  const figures = loadFigures()

  it('full exchange: player orders #2, engine places, engine hands cargo, player places', () => {
    const session = createSession(1, 'ru', figures, 'easy', true)
    expect(session.phase).toBe('you_order')

    const order = checkPlayerOrder(session, 2)
    expect(order.ok).toBe(true)
    if (!order.ok) return
    acceptPlayerOrder(session, order.figure)
    expect(session.phase).toBe('you_place')

    const botOutcome = enginePlaces(session)
    expect(['placed', 'sealed']).toContain(botOutcome.kind)
    expect(session.pendingForBot).toBeNull()
    expect(session.opp.filled.size).toBeGreaterThan(0)

    const handed = botRequestsForYou(session)
    expect(handed).not.toBeNull()
    expect(session.pendingForYou?.id).toBe(handed!.id)
    expect(session.you.available.has(handed!.id)).toBe(false) // выдана — списана

    const candidates = parsePlacement(validNotationFor(handed!, BOT_ROWS), handed!, BOT_ROWS)
    expect(candidates.length).toBeGreaterThan(0)
    const move = playerPlaces(session, candidates)
    if (move.kind === 'placed') {
      expect(session.phase === 'you_order' || session.phase === 'over').toBe(true)
    } else if (move.kind === 'rejected') {
      expect(move.reason.length).toBeGreaterThan(0)
    }
    // scoreOf — чистая функция: счёт совпадает с закрытыми рядами/столбцами
    expect(scoreOf(session.you.filled, BOT_ROWS)).toBe(session.you.score)
  })

  it('records internal response time without turning it into qualification', () => {
    const session = createSession(7, 'ru', figures, 'easy', true)
    markAwaiting(session)
    expect(session.awaitingSince).not.toBeNull()
    const orderRequestedAt = new Date(Date.now() - 1500).toISOString()
    session.awaitingSince = orderRequestedAt

    const order = checkPlayerOrder(session, 2)
    if (!order.ok) throw new Error('figure 2 must be available')
    acceptPlayerOrder(session, order.figure)
    const botMove = enginePlaces(session)
    expect(['placed', 'sealed']).toContain(botMove.kind)

    const botTiming = session.matches.opponent!.moves[0].timing
    expect(botTiming.requestedAt).toBe(orderRequestedAt)
    expect(botTiming.responseMs).toBeGreaterThanOrEqual(1000)
    expect(botTiming.qualification).toBe(false)
    expect(session.awaitingSince).toBeNull()

    const placeRequestedAt = new Date(Date.now() - 700).toISOString()
    session.awaitingSince = placeRequestedAt
    const single = figures.find((f) => f.id === 1)!
    const placed = commitPlayerPlacement(session, single, [[10, 0]], false)
    expect(placed.kind).toBe('placed')

    const selfTiming = session.matches.self!.moves[0].timing
    expect(selfTiming.requestedAt).toBe(placeRequestedAt)
    expect(selfTiming.responseMs).toBeGreaterThanOrEqual(0)
    expect(selfTiming.qualification).toBe(false)
    expect(session.awaitingSince).toBeNull()
    expect(verify(session.matches.self!, { figures }).ok).toBe(true)
  })

  it('used figure cannot be ordered again', () => {
    const session = createSession(1, 'ru', figures, 'easy', true)
    const domino = figures.find((f) => f.id === 2)!
    session.opp.available.delete(2)
    const check = checkPlayerOrder(session, 2)
    expect(check.ok).toBe(false)
    if (!check.ok) expect(check.kind).toBe('used')
    expect(checkPlayerOrder(session, 99).ok).toBe(false)
    void domino
  })

  it('anchorPlacement preserves figure size and dot-1 anchoring', () => {
    const fig: FigureDef = figures.find((f) => f.id === 5)!
    const cells = anchorPlacement(fig, 2, { r: 8, c: 7 })
    expect(cells).toHaveLength(fig.size)
  })
})

describe('44d: a sealed exit loses to the opponent, before the 5-rows score', () => {
  // The verified 4-stack at the entrance (rules.exit44d.test.ts): legal, but A0
  // is walled off. Synthetic figure — the bot kit has no vertical 4-bar here.
  const entranceStack: [number, number][] = [[7, 0], [8, 0], [9, 0], [10, 0]]
  const stackFigure = (): FigureDef => ({
    id: 99,
    name: 'F99',
    label: 'F99',
    cells: entranceStack,
    size: entranceStack.length,
    dots: [0],
  })

  it('bot places it: the player wins, not the bot', () => {
    const check = checkPlacement(entranceStack, new Set(), BOT_ROWS)
    expect(check.ok).toBe(true)
    expect(check.sealsExit).toBe(true)

    const fig = stackFigure()
    const session = createSession(1, 'ru', [], 'easy', true)
    session.pendingForBot = fig
    const outcome = applyBotPlacement(session, fig, entranceStack, false, true)

    expect(outcome.kind).toBe('sealed')
    expect(session.phase).toBe('over')
    expect(session.winner).toBe('you')
    expect(resultKey(session.winner)).toBe('resultYouWin')
  })

  it('player places it: loss even when the same move closes five rows', () => {
    const fiveRows: [number, number][] = [[6, 0], [7, 0], [8, 0], [9, 0], [10, 0]]
    const filled = new Set<string>()
    for (let r = 6; r <= 10; r++) {
      for (let c = 1; c < 15; c++) filled.add(cellKey(r, c))
    }
    const check = checkPlacement(fiveRows, filled, BOT_ROWS)
    expect(check.ok).toBe(true)
    expect(check.sealsExit).toBe(true)

    const fig: FigureDef = {
      id: 98,
      name: 'F98',
      label: 'F98',
      cells: fiveRows,
      size: fiveRows.length,
      dots: [0],
    }
    const session = createSession(2, 'ru', [], 'easy', true)
    session.you.filled = new Set(filled)
    session.pendingForYou = fig
    const outcome = commitPlayerPlacement(session, fig, fiveRows, true)

    expect(outcome.kind).toBe('placed')
    if (outcome.kind !== 'placed') throw new Error(`unexpected outcome: ${outcome.kind}`)
    expect(outcome.sealsExit).toBe(true)
    expect(session.you.score).toBeGreaterThanOrEqual(5)
    expect(session.winner).toBe('opp')
    expect(resultKey(session.winner)).toBe('resultYouLose')
  })
})

describe('pass forfeits five points to the opponent (site canon)', () => {
  it('bot pass: player wins 5:<opp.score> and the final card says «Ваша победа»', () => {
    const session = createSession(91, 'ru', loadFigures(), 'easy', true)
    session.opp.score = 0
    session.pendingForBot = loadFigures().find((f) => f.id === 24)!
    const engine: OpponentEngine = {
      difficulty: 'easy',
      targetWinRate: 0,
      chooseFigureToRequest: () => ({ kind: 'pass', message: '' }),
      decidePlacement: () => ({ kind: 'pass', message: '' }),
      respondToFairPlay: () => ({ kind: 'fair_play_response', approve: true, message: '' }),
    }
    const outcome = enginePlaces(session, engine)

    expect(outcome.kind).toBe('pass')
    expect(session.phase).toBe('over')
    expect(session.winner).toBe('you')
    expect(session.you.score).toBe(5)
    expect(session.opp.score).toBe(0)
    expect(resultKey(session.winner)).toBe('resultYouWin')
    expect(t('ru', resultKey(session.winner))).toBe('Ваша победа')

    const card = finalCard(session)
    expect(card.metrics.closedYou).toBe(5)
    expect(card.metrics.closedOpp).toBe(0)
    expect(card.fallback).toContain('Ваша победа')
    expect(card.fallback).toContain('Счёт: 5 : 0.')
  })

  it('botPasses is idempotent and player pass credits the bot symmetrically', () => {
    const session = createSession(92, 'ru', loadFigures(), 'easy', true)
    session.opp.score = 2
    botPasses(session)
    botPasses(session)
    expect(session.you.score).toBe(5)
    expect(session.opp.score).toBe(2)
    expect(session.winner).toBe('you')

    const other = createSession(93, 'ru', loadFigures(), 'easy', true)
    other.you.score = 3
    playerPasses(other)
    expect(other.you.score).toBe(3)
    expect(other.opp.score).toBe(5)
    expect(other.winner).toBe('opp')
  })
})

describe('two-sided fair play: the player judges the bot', () => {
  // 67 % overhang on one side of a single floor support — fair play is required.
  const overhangCells: [number, number][] = [[8, 0], [9, 0], [10, 0], [9, 1], [9, 2]]
  // Diagonal 3-cell figure: every orientation hangs 2/3 — no clean spot exists.
  const diagonalCells: [number, number][] = [[8, 2], [9, 1], [10, 0]]

  const figure = (id: number, cells: [number, number][]): FigureDef => ({
    id,
    name: `F${id}`,
    label: `F${id}`,
    cells,
    size: cells.length,
    dots: [0],
  })

  const engineWith = (cells: [number, number][]): OpponentEngine => ({
    difficulty: 'hard',
    targetWinRate: 0,
    chooseFigureToRequest: () => ({ kind: 'pass', message: '' }),
    decidePlacement: () => ({ kind: 'place', cells, message: '' }),
    respondToFairPlay: () => ({ kind: 'fair_play_response', approve: false, message: '' }),
  })

  const orderedSession = (id: number, cells: [number, number][]): BotSession => {
    const fig = figure(id, cells)
    const session = createSession(id, 'ru', [], 'hard', true)
    session.opp.available.set(fig.id, fig)
    acceptPlayerOrder(session, fig)
    return session
  }

  it('asks the player instead of letting the bot judge itself', () => {
    const check = checkPlacement(overhangCells, new Set(), BOT_ROWS)
    expect(check.ok).toBe(false)
    expect(check.needsFairPlay).toBe(true)

    const session = orderedSession(97, overhangCells)
    const ask = enginePlaces(session, engineWith(overhangCells))

    expect(ask.kind).toBe('fairplay_ask')
    if (ask.kind !== 'fairplay_ask') throw new Error(`unexpected outcome: ${ask.kind}`)
    expect(ask.pct).toBe(67)
    expect(session.phase).toBe('you_fairplay')
    expect(session.pendingBotFairPlay?.cells).toEqual(overhangCells)
    expect(session.opp.filled.size).toBe(0)
  })

  it('a veto with a clean alternative returns the cargo for re-ordering', () => {
    const fig = figure(97, overhangCells)
    const session = orderedSession(97, overhangCells)
    enginePlaces(session, engineWith(overhangCells))

    const verdict = respondToBotFairPlay(session, false)

    expect(verdict.kind).toBe('fairplay_declined')
    expect(session.opp.available.has(fig.id)).toBe(true)
    expect(session.pendingForBot).toBeNull()
    expect(session.phase).toBe('you_order')
    expect(session.opp.filled.size).toBe(0)
  })

  it('approval places the load and carries the percentage to the report', () => {
    const fig = figure(97, overhangCells)
    const session = orderedSession(97, overhangCells)
    enginePlaces(session, engineWith(overhangCells))

    const verdict = respondToBotFairPlay(session, true)

    expect(verdict.kind).toBe('placed')
    if (verdict.kind !== 'placed') throw new Error(`unexpected outcome: ${verdict.kind}`)
    expect(verdict.pct).toBe(67)
    expect(verdict.overridden).toBe(false)
    expect(session.opp.filled.size).toBe(fig.size)
    expect(session.opp.available.has(fig.id)).toBe(false)
  })

  it('a veto cannot block the only legal spot — the exception is logged', () => {
    const fig = figure(96, diagonalCells)
    const session = orderedSession(96, diagonalCells)
    enginePlaces(session, engineWith(diagonalCells))

    const verdict = respondToBotFairPlay(session, false)

    expect(verdict.kind).toBe('placed')
    if (verdict.kind !== 'placed') throw new Error(`unexpected outcome: ${verdict.kind}`)
    expect(verdict.overridden).toBe(true)
    expect(verdict.pct).toBe(67)
    expect(session.opp.filled.size).toBe(fig.size)
    expect(session.opp.available.has(fig.id)).toBe(false)
  })

  it('the same veto override applies when the bot judges the player', () => {
    const fig = figure(95, diagonalCells)
    const session = createSession(95, 'ru', [], 'hard', true)
    session.pendingForYou = fig

    const outcome = playerPlaces(session, [diagonalCells])

    expect(outcome.kind).toBe('placed')
    if (outcome.kind !== 'placed') throw new Error(`unexpected outcome: ${outcome.kind}`)
    expect(outcome.overridden).toBe(true)
    expect(session.you.filled.size).toBe(fig.size)
  })

  it('an illegal engine answer also leaves the cargo intact', () => {
    const fig = figure(97, overhangCells)
    const session = orderedSession(97, overhangCells)

    const outcome = enginePlaces(session, engineWith([[99, 99]]))

    expect(outcome.kind).toBe('fairplay_declined')
    expect(session.opp.available.has(fig.id)).toBe(true)
    expect(session.opp.filled.size).toBe(0)
  })
})

describe('bot i18n: rules follow the per-side overhang canon', () => {
  const markers: Record<Lang, string> = {
    ru: 'по сторонам',
    be: 'па баках',
    en: 'per side',
  }

  for (const lang of ['ru', 'be', 'en'] as const) {
    it(`${lang} explains sides and two-sided fair play`, () => {
      const rules = t(lang, 'rules')
      expect(rules).toContain(markers[lang])
      expect(rules).toMatch(/50%/)
      expect(rules.toLowerCase()).toMatch(/fair play/)
      expect(rules).not.toMatch(/\{[a-zA-Z]+\}/)
    })

    it(`${lang} has the two-sided fair-play prompts`, () => {
      for (const key of [
        'botFairPlayAsk',
        'botFairPlayRejected',
        'botFairPlayOverridden',
        'playerFairPlayOverridden',
        'fairPlayAnswerBad',
        'phaseYouFairPlay',
      ]) {
        const line = t(lang, key, { fig: 'F01', pct: 67 })
        expect(line).not.toBe(key)
        expect(line).not.toMatch(/\{[a-zA-Z]+\}/)
      }
    })
  }
})

describe('bot i18n: notation-only placement', () => {
  for (const lang of ['ru', 'be', 'en'] as const) {
    it(`${lang} explains two points and never leaves a placeholder`, () => {
      const note = t(lang, 'notation')
      const hint = t(lang, 'placementHint')
      expect(note).toContain('24B14A11')
      expect(note).toContain('01A0')
      expect(hint).toContain('24B14A11')
      expect(t(lang, 'btnNotation')).not.toBe('btnNotation')
      expect(t(lang, 'yourCargo', { fig: 'F24', size: 5, hint })).not.toMatch(/\{[a-zA-Z]+\}/)
      expect(t(lang, 'notationFix', { given: '24F10E12', fig: 'F24', suggested: '24E10F12', hint })).not.toMatch(/\{[a-zA-Z]+\}/)
      expect(note).not.toMatch(/\{[a-zA-Z]+\}/)
    })
  }
})

describe('canonical matchlog for Telegram practice', () => {
  it('keeps one full record per container and verifies both', () => {
    const figures = loadFigures()
    const session = createSession(11, 'ru', figures, 'easy', true)
    const engine: OpponentEngine = {
      difficulty: 'easy',
      targetWinRate: 0,
      chooseFigureToRequest: () => ({ kind: 'pass', message: '' }),
      decidePlacement: () => ({ kind: 'place', cells: [[10, 0], [10, 1]], message: '' }),
      respondToFairPlay: () => ({ kind: 'fair_play_response', approve: true, message: '' }),
    }
    const botFig = figures.find((f) => f.id === 2)!
    session.pendingForBot = botFig
    const botMove = enginePlaces(session, engine)
    expect(botMove.kind).toBe('placed')

    const playerFig = figures.find((f) => f.id === 1)!
    session.pendingForYou = playerFig
    const playerCells: [number, number][] = [[10, 2]]
    const playerMove = playerPlaces(session, [playerCells])
    expect(playerMove.kind).toBe('placed')

    const opponent = session.matches.opponent
    const self = session.matches.self
    expect(opponent).not.toBeNull()
    expect(self).not.toBeNull()
    expect(opponent!.id).toBe(self!.id)
    expect(opponent!.moves.map((m) => m.side)).toEqual(['opponent'])
    expect(self!.moves.map((m) => m.side)).toEqual(['self'])
    for (const record of [opponent!, self!]) {
      expect(record.format).toBe('puzzlestow-match')
      expect(record.scope).toBe('full')
      expect(record.moves.every((m) => m.timing.qualification === false)).toBe(true)
      expect(verify(record, { figures }).ok).toBe(true)
    }
  })

  it('does not fabricate a record for synthetic dev figures', () => {
    const session = createSession(12, 'ru', [], 'easy', true)
    expect(session.matches).toEqual({ self: null, opponent: null })
  })
})

describe('inline keyboards (phase A)', () => {
  it('menu has one primary action, PvP mini app, help and channel', () => {
    const menu = menuKeyboard('ru')
    expect(menu.inline_keyboard[0]).toHaveLength(1)
    expect(menu.inline_keyboard[0][0]).toMatchObject({ callback_data: CB.play, style: 'primary' })
    expect(menu.inline_keyboard[1][0]).toMatchObject({ web_app: { url: pvpAppUrl('ru') } })
    const channel = menu.inline_keyboard[2].find((b) => b.url)
    expect(channel?.url).toBe(CHANNEL_URL)
    expect(menu.inline_keyboard.flat().every((b) => Boolean(b.callback_data || b.url || b.web_app))).toBe(true)
  })

  it('PvP keyboard opens the Mini App as a web_app button', () => {
    const kb = pvpKeyboard('en')
    expect(kb.inline_keyboard).toHaveLength(1)
    expect(kb.inline_keyboard[0][0]).toMatchObject({ web_app: { url: pvpAppUrl('en') }, style: 'primary' })
    expect(PVP_APP_URL).toBe('https://www.puzzlestow.com/tg-pvp')
    expect(pvpAppUrl('ru')).toBe('https://www.puzzlestow.com/tg-pvp?lang=ru')
    expect(pvpAppUrl('be', 'ABC234')).toBe('https://www.puzzlestow.com/tg-pvp?lang=by&startapp=ABC234')
  })

  it('parses a PvP invite delivered as /start CODE or /startapp CODE', () => {
    expect(parsePvpInvite('/start ABC234')).toBe('ABC234')
    expect(parsePvpInvite('/startapp abc234')).toBe('ABC234')
    expect(parsePvpInvite('/start 24789H')).toBe('24789H')
    expect(parsePvpInvite('/start daily_1')).toBeNull()
    expect(parsePvpInvite('/start rules')).toBeNull()
    expect(parsePvpInvite('/start AB')).toBeNull()
    expect(parsePvpInvite('/start ABC234 ')).toBe('ABC234')
  })

  it('invite keyboard opens the Mini App with the code and the bot language', () => {
    const kb = pvpInviteKeyboard('ru', 'ABC234')
    expect(kb.inline_keyboard[0][0]).toMatchObject({
      web_app: { url: 'https://www.puzzlestow.com/tg-pvp?lang=ru&startapp=ABC234' },
      style: 'primary',
    })
  })

  it('order grid keeps 27 stable slots, five per row', () => {
    const available = new Set([1, 2, 3, 5, 27])
    const kb = orderKeyboard(available)
    const buttons = kb.inline_keyboard.flat()
    expect(buttons).toHaveLength(27)
    expect(kb.inline_keyboard.map((r) => r.length)).toEqual([5, 5, 5, 5, 5, 2])
    expect(buttons[0]).toMatchObject({ text: '01', callback_data: 'a:o:1' })
    expect(buttons[3].text).toBe('·04') // отгружена, но позиция не съезжает
    expect(buttons[26]).toMatchObject({ text: '27', callback_data: 'a:o:27' })
  })

  it('fair play uses success and danger colours', () => {
    const kb = fairPlayKeyboard('en')
    expect(kb.inline_keyboard[0].map((b) => b.style)).toEqual(['success', 'danger'])
    expect(kb.inline_keyboard[0].map((b) => b.callback_data)).toEqual([CB.fairYes, CB.fairNo])
  })

  it('final offers a review, a rematch and the channel', () => {
    const kb = finalKeyboard('be')
    expect(kb.inline_keyboard[0][0]).toMatchObject({ callback_data: CB.review })
    expect(kb.inline_keyboard[0][1]).toMatchObject({ callback_data: CB.again, style: 'primary' })
    expect(kb.inline_keyboard[1][0].url).toBe(CHANNEL_URL)
  })

  it('parses every callback the keyboards produce', () => {
    expect(parseCallback(CB.play)).toEqual({ kind: 'play' })
    expect(parseCallback(CB.again)).toEqual({ kind: 'again' })
    expect(parseCallback(CB.review)).toEqual({ kind: 'review' })
    expect(parseCallback(CB.rules)).toEqual({ kind: 'rules' })
    expect(parseCallback(CB.notation)).toEqual({ kind: 'notation' })
    expect(parseCallback(CB.cargo)).toEqual({ kind: 'cargo' })
    expect(parseCallback(CB.status)).toEqual({ kind: 'status' })
    expect(parseCallback(CB.fairYes)).toEqual({ kind: 'fair', approve: true })
    expect(parseCallback(CB.fairNo)).toEqual({ kind: 'fair', approve: false })
    expect(parseCallback('a:o:16')).toEqual({ kind: 'order', figureId: 16 })
  })

  it('rejects malformed callbacks instead of guessing', () => {
    expect(parseCallback(undefined)).toEqual({ kind: 'unknown' })
    expect(parseCallback('')).toEqual({ kind: 'unknown' })
    expect(parseCallback('a:o:0')).toEqual({ kind: 'unknown' })
    expect(parseCallback('a:o:28')).toEqual({ kind: 'unknown' })
    expect(parseCallback('a:o:xx')).toEqual({ kind: 'unknown' })
    expect(parseCallback('/play')).toEqual({ kind: 'unknown' })
  })

  it('button labels exist in RU, BY and EN', () => {
    for (const lang of ['ru', 'be', 'en'] as const) {
      for (const key of ['btnPlay', 'btnPvp', 'pvpIntro', 'btnHow', 'btnChannel', 'btnCargo', 'btnRules', 'btnAgain', 'btnReview', 'btnOpenSite', 'btnOpenReviewTopic', 'btnAllow', 'btnVeto', 'staleButton']) {
        const value = t(lang, key)
        expect(value).not.toBe(key)
        expect(value.length).toBeGreaterThan(1)
      }
    }
  })

  it('asks for the ordered figure only once after the coin toss', () => {
    for (const lang of ['ru', 'be', 'en'] as const) {
      const coin = t(lang, 'coinYou')
      const order = t(lang, 'youOrder')
      expect(coin).not.toMatch(/1\s*[–-]\s*27/)
      expect(coin).not.toMatch(/\d{2}/)
      expect(order).toMatch(/1\s*[–-]\s*27/)
    }
  })
})

describe('callback routing (phase A)', () => {
  /** Перехват Bot API: тест не должен ходить в сеть. */
  async function withFetch<T>(run: (calls: { method: string; body: Record<string, unknown> }[]) => Promise<T>): Promise<T> {
    const calls: { method: string; body: Record<string, unknown> }[] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = String(input).split('/').pop() ?? ''
      const body = readBody(init)
      calls.push({ method, body })
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 })
    }) as typeof fetch
    try {
      return await run(calls)
    } finally {
      globalThis.fetch = original
    }
  }

  const press = (data: string, chatId = 77) => ({
    update_id: 1,
    callback_query: { id: 'cb-1', data, from: { language_code: 'ru' }, message: { message_id: 5, chat: { id: chatId } } },
  })

  it('/pvp replies with the Mini App web_app button', async () => {
    const store = new MemorySessionStore()
    await withFetch(async (calls) => {
      await routeUpdate(
        't',
        { update_id: 1, message: { message_id: 3, chat: { id: 78 }, from: { language_code: 'ru' }, text: '/pvp' } },
        { figures: loadFigures(), store },
      )
      const msg = calls.find((c) => c.method === 'sendMessage')
      expect(msg).toBeTruthy()
      const markup = JSON.stringify(msg?.body.reply_markup)
      expect(markup).toContain(`"web_app":{"url":"${pvpAppUrl('ru')}"}`)
    })
  })

  it('/start CODE opens the PvP Mini App instead of the bot game menu', async () => {
    const store = new MemorySessionStore()
    await withFetch(async (calls) => {
      await routeUpdate(
        't',
        { update_id: 1, message: { message_id: 4, chat: { id: 79 }, from: { language_code: 'ru' }, text: '/start ABC234' } },
        { figures: loadFigures(), store },
      )
      const msg = calls.find((c) => c.method === 'sendMessage' && String(c.body.text ?? '').includes('ABC234'))
      expect(msg).toBeTruthy()
      const markup = JSON.stringify(msg?.body.reply_markup)
      expect(markup).toContain(`"web_app":{"url":"${pvpAppUrl('ru', 'ABC234')}"}`)
      expect(markup).not.toContain('"callback_data":"a:play"')
    })
  })

  it('answers the press and starts a game', async () => {
    const store = new MemorySessionStore()
    await withFetch(async (calls) => {
      await routeUpdate('t', press(CB.play), { figures: loadFigures(), store })
      expect(calls.map((c) => c.method)).toContain('answerCallbackQuery')
      expect(calls.some((c) => c.method === 'sendMessage')).toBe(true)
    })
    expect(await store.load(77)).not.toBeNull()
  })

  it('asks for the first figure once when the player moves first', async () => {
    const store = new MemorySessionStore()
    const random = Math.random
    Math.random = () => 0 // playerFirst
    try {
      await withFetch(async (calls) => {
        await routeUpdate('t', press(CB.play), { figures: loadFigures(), store })
        const texts = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
        const captions = calls.filter((c) => c.method === 'sendPhoto').map((c) => String(c.body.caption ?? ''))
        // Вопрос живёт в caption под карточкой груза, а не отдельным сообщением.
        expect([...texts, ...captions].filter((value) => value.includes('Заказывай'))).toHaveLength(1)
        expect(texts.filter((value) => value.includes('запрашиваете груз первым'))).toHaveLength(1)
        // Контейнеры и панель figure видны уже на заказе: игрок видит, из чего выбирает.
        expect(calls.filter((c) => c.method === 'sendPhoto')).toHaveLength(3)
        // Кнопок заказа нет: номер вводится сообщением.
        expect(JSON.stringify(calls.map((c) => c.body.reply_markup ?? null))).not.toContain('a:o:')
      })
    } finally {
      Math.random = random
    }
  })

  it('takes the ordered figure number as a typed message', async () => {
    const store = new MemorySessionStore()
    const session = createSession(79, 'ru', loadFigures(), 'easy', true)
    await store.save(session)
    await withFetch(async () => {
      await routeUpdate(
        't',
        { update_id: 1, message: { message_id: 3, chat: { id: 79 }, from: { language_code: 'ru' }, text: '16' } },
        { figures: loadFigures(), store },
      )
    })
    const saved = await store.load(79)
    expect(saved?.opp.available.has(16)).toBe(false) // фигура ушла из груза бота
    expect(saved?.phase === 'you_place' || saved?.phase === 'over').toBe(true)
  })

  it('explains a bare figure number typed instead of a move notation', async () => {
    const figures = loadFigures()
    const store = new MemorySessionStore()
    const session = createSession(81, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 10)!
    await store.save(session)
    await withFetch(async (calls) => {
      await routeUpdate(
        't',
        { update_id: 1, message: { message_id: 1, chat: { id: 81 }, from: { language_code: 'ru' }, text: '11' } },
        { figures, store },
      )
      await routeUpdate(
        't',
        { update_id: 2, message: { message_id: 2, chat: { id: 81 }, from: { language_code: 'ru' }, text: '10' } },
        { figures, store },
      )
      const texts = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
      expect(texts.some((value) => value.includes('Вы ввели 11') && value.includes('F10'))).toBe(true)
      expect(texts.some((value) => value.includes('Нужна нотация хода'))).toBe(true)
      expect(texts.some((value) => value.includes('не понял'))).toBe(false)
    })
    expect((await store.load(81))?.phase).toBe('you_place')
  })

  it('explains swapped point coordinates instead of a generic “did not understand”', async () => {
    const figures = loadFigures()
    const store = new MemorySessionStore()
    const session = createSession(82, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 24)!
    await store.save(session)
    await withFetch(async (calls) => {
      await routeUpdate(
        't',
        {
          update_id: 1,
          message: { message_id: 1, chat: { id: 82 }, from: { language_code: 'ru' }, text: '24f10e12' },
        },
        { figures, store },
      )
      const texts = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
      expect(texts.some((value) => value.includes('Вы ввели 24F10E12') && value.includes('24E10F12'))).toBe(true)
      expect(texts.some((value) => value.includes('не понял'))).toBe(false)
    })
    expect((await store.load(82))?.phase).toBe('you_place')
  })

  it('shows the exact width reason for an unreachable F26 (Snap115)', async () => {
    // Snap115 board: rows A (bottom) … K (top), filled columns per row.
    const occupied: Record<string, number[]> = {
      K: [13, 14], J: [13, 14], I: [13, 14], H: [5, 7, 8, 10, 13, 14],
      G: [5, 6, 7, 8, 9, 10, 13, 14],
      F: [4, 5, 6, 7, 8, 9, 10, 12, 13, 14],
      E: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
      D: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
      C: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
      B: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
      A: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
    }
    const figures = loadFigures()
    const store = new MemorySessionStore()
    const session = createSession(83, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 26)!
    for (const [label, cols] of Object.entries(occupied)) {
      const r = 10 - 'ABCDEFGHIJK'.indexOf(label)
      for (const c of cols) session.you.filled.add(cellKey(r, c))
    }
    await store.save(session)
    await withFetch(async (calls) => {
      await routeUpdate(
        't',
        {
          update_id: 1,
          message: { message_id: 1, chat: { id: 83 }, from: { language_code: 'ru' }, text: '26f11i12' },
        },
        { figures, store },
      )
      const texts = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
      expect(texts.some((value) => value.includes('нельзя развернуть на месте установки') && value.includes('шириной 2 кл.'))).toBe(true)
      expect(texts.some((value) => value.includes('Этот ход нарушает правило: Ход нарушает правило'))).toBe(false)
    })
    expect((await store.load(83))?.phase).toBe('you_place')
  })

  it('rejects out-of-range and malformed order numbers clearly', async () => {
    const store = new MemorySessionStore()
    await store.save(createSession(80, 'ru', loadFigures(), 'easy', true))
    await withFetch(async (calls) => {
      for (const [index, text] of ['87', '28', '0', '16abc', '168'].entries()) {
        await routeUpdate(
          't',
          { update_id: index + 1, message: { message_id: index + 1, chat: { id: 80 }, from: { language_code: 'ru' }, text } },
          { figures: loadFigures(), store },
        )
      }
      const texts = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
      expect(texts.filter((value) => value.includes('Некорректный номер'))).toHaveLength(5)
      expect(texts.some((value) => value.includes('уже отгружена'))).toBe(false)
    })
    const saved = await store.load(80)
    expect(saved?.opp.available.size).toBe(27) // ни один заказ не был принят
    expect(saved?.phase).toBe('you_order')
  })

  it('tells the player when an old order button is pressed', async () => {
    const store = new MemorySessionStore()
    await withFetch(async (calls) => {
      await routeUpdate('t', press('a:o:16'), { figures: loadFigures(), store })
      const texts = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
      expect(texts.some((text) => text.includes('Кнопка устарела'))).toBe(true)
    })
  })

  it('clears the order grid once a figure is taken', async () => {
    const store = new MemorySessionStore()
    const session = createSession(77, 'ru', loadFigures(), 'easy', true)
    await store.save(session)
    await withFetch(async (calls) => {
      await routeUpdate('t', press('a:o:2'), { figures: loadFigures(), store })
      expect(calls.some((c) => c.method === 'editMessageReplyMarkup')).toBe(true)
    })
  })

  it('deletes stale dialog messages and the order grid on the next move', async () => {
    const store = new MemorySessionStore()
    const session = createSession(78, 'ru', loadFigures(), 'easy', true)
    session.ephemeral = [55]
    session.orderMessageId = 66
    await store.save(session)
    await withFetch(async (calls) => {
      await routeUpdate('t', press('a:o:2', 78), { figures: loadFigures(), store })
      const deleted = calls.filter((c) => c.method === 'deleteMessage').map((c) => c.body.message_id)
      expect(deleted).toContain(55) // мусор прошлого апдейта
      expect(deleted).toContain(66) // сетка заказа после выбора
      const saved = await store.load(78)
      expect(saved?.ephemeral ?? []).not.toContain(55)
      expect(saved?.orderMessageId).toBeNull()
    })
  })
})

describe('unfinished game is a choice, not a dead end', () => {
  async function withFetch<T>(run: (calls: { method: string; body: Record<string, unknown> }[]) => Promise<T>): Promise<T> {
    const calls: { method: string; body: Record<string, unknown> }[] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = String(input).split('/').pop() ?? ''
      const body = readBody(init)
      calls.push({ method, body })
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 })
    }) as typeof fetch
    try {
      return await run(calls)
    } finally {
      globalThis.fetch = original
    }
  }

  const text = (value: string, chatId = 91) => ({
    update_id: 1,
    message: { message_id: 3, chat: { id: chatId }, from: { language_code: 'ru' }, text: value },
  })

  it('keyboard offers continue and start over', () => {
    const kb = activeGameKeyboard('ru')
    expect(kb.inline_keyboard[0].map((b) => b.callback_data)).toEqual([CB.resume, CB.restart])
    expect(parseCallback(CB.resume)).toEqual({ kind: 'resume' })
    expect(parseCallback(CB.restart)).toEqual({ kind: 'restart' })
  })

  it('/play on an active game deletes old widgets and starts over', async () => {
    const store = new MemorySessionStore()
    const old = createSession(91, 'ru', loadFigures(), 'easy', true)
    old.containerPhotoId = 40
    old.cargoPhotoId = 41
    old.figuresPhotoId = 42
    await store.save(old)
    const random = Math.random
    Math.random = () => 0.9 // botFirst —稳定断言 монетки
    try {
      await withFetch(async (calls) => {
        await routeUpdate('t', text('/play'), { figures: loadFigures(), store })
        const deleted = calls.filter((c) => c.method === 'deleteMessage').map((c) => c.body.message_id)
        expect(deleted).toEqual(expect.arrayContaining([40, 41, 42]))
        const sent = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
        expect(sent.some((value) => value.includes('запрашиваю груз первым'))).toBe(true)
        expect(sent.some((value) => value.includes('Партия идёт'))).toBe(false)
        expect(calls.filter((c) => c.method === 'sendPhoto')).toHaveLength(3)
      })
    } finally {
      Math.random = random
    }
  })

  it('shows the bot move directly under the containers, without a bottom message', async () => {
    const store = new MemorySessionStore()
    const session = createSession(78, 'ru', loadFigures(), 'easy', true)
    session.lastMoveNote = 'F22 разместил как 22C10B12\nСчёт: 0 : 0. Ваш ход.'
    await store.save(session)
    await withFetch(async (calls) => {
      await routeUpdate('t', text('/resume', 78), { figures: loadFigures(), store })
      const captions = calls.filter((c) => c.method === 'sendPhoto' || c.method === 'editMessageMedia')
        .map((c) => String(c.body.caption ?? ''))
      expect(captions[0]).toContain('F22 разместил как 22C10B12')
      expect(captions[0]).toContain('Счёт: 0 : 0. Ваш ход.')
      const texts = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
      expect(texts.some((value) => value.includes('разместил как'))).toBe(false)
    })
  })

  it('resume repeats the exact question the game stopped at', async () => {
    const store = new MemorySessionStore()
    await store.save(createSession(92, 'ru', loadFigures(), 'easy', true))
    await withFetch(async (calls) => {
      await routeUpdate(
        't',
        { update_id: 2, callback_query: { id: 'cb', data: CB.resume, from: { language_code: 'ru' }, message: { message_id: 4, chat: { id: 92 } } } },
        { figures: loadFigures(), store },
      )
      const texts = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
      const captions = calls.filter((c) => c.method === 'sendPhoto').map((c) => String(c.body.caption ?? ''))
      expect([...texts, ...captions].some((value) => value.includes('Заказывайте мне груз'))).toBe(true)
    })
  })

  it('start over replaces the stored session with a fresh one', async () => {
    const store = new MemorySessionStore()
    await store.save(createSession(93, 'ru', loadFigures(), 'easy', true))
    await withFetch(async () => {
      await routeUpdate(
        't',
        { update_id: 3, callback_query: { id: 'cb', data: CB.restart, from: { language_code: 'ru' }, message: { message_id: 5, chat: { id: 93 } } } },
        { figures: loadFigures(), store },
      )
    })
    const saved = await store.load(93)
    expect(saved).not.toBeNull()
    // Монетка случайна: у первого хода уже выданная фигура лежит в pending.
    expect(saved!.you.available.size + (saved!.pendingForYou ? 1 : 0)).toBe(27)
    expect(saved!.opp.available.size + (saved!.pendingForBot ? 1 : 0)).toBe(27)
    expect(saved!.you.score).toBe(0)
    expect(saved!.opp.score).toBe(0)
  })
})


describe('final rich card (phase A2)', () => {
  const richTable = (card: ReturnType<typeof finalCard>) => {
    const block = card.rich_message.blocks.find((b) => b.type === 'table')
    if (!block || block.type !== 'table') throw new Error('final card has no table block')
    return block
  }

  it('builds a native table with the same numbers as the text fallback', () => {
    const figures = loadFigures()
    const session = createSession(121, 'ru', figures, 'easy', true)
    const fig = figures.find((f) => f.id === 2)!
    session.pendingForYou = fig
    session.phase = 'you_place'
    session.awaitingSince = new Date(Date.now() - 38_000).toISOString()
    const candidates = parsePlacement('02A0A1', fig, BOT_ROWS)
    const outcome = playerPlaces(session, candidates)
    if (outcome.kind !== 'placed') throw new Error(`unexpected outcome: ${outcome.kind}`)

    const card = finalCard(session)
    const table = richTable(card)
    expect(card.rich_message.blocks[0]).toMatchObject({ type: 'heading' })
    expect(table.cells[0].map((c) => c.text)).toEqual(['Показатель', 'Вы', 'Бот'])
    expect(table.cells[1][1].text).toBe(String(session.you.score))
    expect(table.cells[1][2].text).toBe(String(session.opp.score))
    expect(table.cells[2][1].text).toBe(String(27 - session.you.available.size))
    expect(table.cells[3][1].text).toBe('1')
    expect(table.cells[4][2].text).toBe('—')
    expect(table.is_bordered).toBe(true)
    expect(table.is_striped).toBe(true)
    expect(card.metrics.avgResponseMs).toBeGreaterThan(30_000)
    expect(card.fallback).toContain('Средний ответ')
    expect(card.fallback).toContain(`Счёт: ${session.you.score} : ${session.opp.score}.`)
  })

  it('has the same metric labels in RU, BY and EN', () => {
    for (const lang of ['ru', 'be', 'en'] as const) {
      const session = createSession(122, lang, loadFigures(), 'easy', true)
      const table = richTable(finalCard(session))
      expect(table.cells[0].map((c) => c.text)).toEqual([
        t(lang, 'finalMetric'),
        t(lang, 'finalYou'),
        t(lang, 'finalBot'),
      ])
      expect(table.cells[3][0].text).toBe(t(lang, 'finalMoves'))
    }
  })

  async function withApi<T>(run: (calls: { method: string; body: Record<string, unknown> }[]) => Promise<T>, failRich = false): Promise<T> {
    const calls: { method: string; body: Record<string, unknown> }[] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = String(input).split('/').pop() ?? ''
      const body = readBody(init)
      calls.push({ method, body })
      const payload = failRich && method === 'sendRichMessage'
        ? { ok: false, description: 'sendRichMessage is not supported' }
        : { ok: true, result: { message_id: 1 } }
      return new Response(JSON.stringify(payload), { status: 200 })
    }) as typeof fetch
    try {
      return await run(calls)
    } finally {
      globalThis.fetch = original
    }
  }

  async function passSession(chatId: number) {
    const store = new MemorySessionStore()
    const figures = loadFigures()
    const session = createSession(chatId, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 2)!
    await store.save(session)
    return store
  }

  const passUpdate = (chatId: number) => ({
    update_id: 1,
    message: { message_id: 7, chat: { id: chatId }, from: { language_code: 'ru' }, text: 'пас' },
  })

  it('sends the rich final card with the same keyboard', async () => {
    const store = await passSession(123)
    await withApi(async (calls) => {
      await routeUpdate('t', passUpdate(123), { figures: loadFigures(), store })
      const rich = calls.filter((c) => c.method === 'sendRichMessage')
      expect(rich).toHaveLength(1)
      expect(rich[0].body.rich_message).toMatchObject({ blocks: expect.any(Array) })
      expect(rich[0].body.reply_markup).toMatchObject({ inline_keyboard: expect.any(Array) })
      expect(calls.filter((c) => c.method === 'sendMessage').some((c) => String(c.body.text).includes('Партия окончена'))).toBe(false)
    })
    // Сессия остаётся в store с phase 'over': из неё кнопка «Разбор» собирает файл партии.
    const saved = await store.load(123)
    expect(saved?.phase).toBe('over')
    expect(saved?.winner).toBe('opp')
    expect(saved?.matches.self).not.toBeNull()
  })

  it('falls back to full text when the API rejects rich messages', async () => {
    const store = await passSession(124)
    await withApi(async (calls) => {
      await routeUpdate('t', passUpdate(124), { figures: loadFigures(), store })
      expect(calls.some((c) => c.method === 'sendRichMessage')).toBe(true)
      const texts = calls.filter((c) => c.method === 'sendMessage').map((c) => String(c.body.text))
      expect(texts.some((text) => text.includes('Партия скончана') || text.includes('Партия окончена'))).toBe(true)
      expect(texts.some((text) => text.includes('Средний ответ'))).toBe(true)
    }, true)
  })
})


describe('private-chat topics (phase A3)', () => {
  interface ApiCall {
    method: string
    body: Record<string, unknown>
  }

  async function withTopicsApi<T>(
    run: (calls: ApiCall[]) => Promise<T>,
    topicsEnabled = true,
  ): Promise<T> {
    const calls: ApiCall[] = []
    let nextThread = 100
    const original = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = String(input).split('/').pop() ?? ''
      const body = readBody(init)
      calls.push({ method, body })
      if (method === 'createForumTopic') {
        if (!topicsEnabled) {
          return new Response(JSON.stringify({ ok: false, description: 'forum topic mode is off' }), { status: 200 })
        }
        const id = nextThread++
        return new Response(JSON.stringify({
          ok: true,
          result: { message_thread_id: id, name: body.name, icon_color: body.icon_color },
        }), { status: 200 })
      }
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 })
    }) as typeof fetch
    try {
      return await run(calls)
    } finally {
      globalThis.fetch = original
    }
  }

  const update = (chatId: number, text: string, threadId?: number) => ({
    update_id: 1,
    message: {
      message_id: 3,
      chat: { id: chatId },
      from: { language_code: 'ru' },
      text,
      ...(threadId == null ? {} : { message_thread_id: threadId }),
    },
  })

  const depsFor = () => ({
    figures: loadFigures(),
    store: new MemorySessionStore(),
    topics: new MemoryTopicStore(),
  })

  it('creates three topics once and shows an open-topic button in General', async () => {
    const deps = depsFor()
    await withTopicsApi(async (calls) => {
      await routeUpdate('t', update(201, '/start'), deps)
      const created = calls.filter((c) => c.method === 'createForumTopic')
      expect(created).toHaveLength(3)
      expect(created.map((c) => c.body.name)).toEqual(['🎮 Партия', '🎯 Задача дня', '📖 Разборы'])
      const sent = calls.filter((c) => c.method === 'sendMessage')
      const welcome = sent.find((c) => String(c.body.text).includes('Здравствуйте'))
      expect(welcome).toBeDefined()
      // /start пришёл без thread_id: отвечаем в General, иначе текст уйдёт в скрытую тему.
      expect(welcome!.body.message_thread_id).toBeUndefined()
      expect(String(welcome!.body.text)).toContain('Партию можно вести прямо здесь')
      expect(JSON.stringify(welcome!.body.reply_markup)).toContain('Перейти в тему «Партия»')
      expect(JSON.stringify(welcome!.body.reply_markup)).toContain('https://t.me/puzzlestow_bot/100')
      expect(sent.some((c) => c.body.message_thread_id === 101)).toBe(true)
      expect(sent.some((c) => c.body.message_thread_id === 102)).toBe(true)
      expect(await deps.topics!.load(201)).toEqual({ game: 100, daily: 101, review: 102 })
    })

    await withTopicsApi(async (calls) => {
      await routeUpdate('t', update(201, '/start'), deps)
      expect(calls.filter((c) => c.method === 'createForumTopic')).toHaveLength(0)
      const welcome = calls.find((c) => c.method === 'sendMessage' && String(c.body.text).includes('Здравствуйте'))
      expect(JSON.stringify(welcome!.body.reply_markup)).toContain('https://t.me/puzzlestow_bot/100')
    })
  })

  it('/play outside the game topic points to the game topic', async () => {
    const deps = depsFor()
    await withTopicsApi(async () => {
      await routeUpdate('t', update(202, '/start'), deps)
    })
    await withTopicsApi(async (calls) => {
      await routeUpdate('t', update(202, '/play', 101), deps)
      const sent = calls.filter((c) => c.method === 'sendMessage')
      const hint = sent.find((c) => String(c.body.text).includes('Игра живёт'))
      expect(hint).toBeDefined()
      expect(hint!.body.message_thread_id).toBe(101)
      expect(JSON.stringify(hint!.body.reply_markup)).toContain('https://t.me/puzzlestow_bot/100')
    })
    expect(await deps.store.load(202)).toBeNull()
  })

  it('the game itself stays in the game topic', async () => {
    const deps = depsFor()
    await withTopicsApi(async () => {
      await routeUpdate('t', update(203, '/start'), deps)
    })
    await withTopicsApi(async (calls) => {
      await routeUpdate('t', update(203, '/play', 100), deps)
      const sent = calls.filter((c) => c.method === 'sendMessage')
      expect(sent.length).toBeGreaterThan(0)
      expect(sent.every((c) => c.body.message_thread_id === 100)).toBe(true)
    })
    expect(await deps.store.load(203)).not.toBeNull()
  })

  it('/start CODE keeps the Mini App button visible when the topic sidebar is hidden', async () => {
    const deps = depsFor()
    await withTopicsApi(async () => {
      await routeUpdate('t', update(205, '/start'), deps)
    })
    await withTopicsApi(async (calls) => {
      // Клиент скрыл сайдбар тем: /start CODE пришёл без message_thread_id.
      await routeUpdate('t', update(205, '/start ABC234'), deps)
      const invite = calls.find((c) => c.method === 'sendMessage' && String(c.body.text ?? '').includes('ABC234'))
      expect(invite).toBeDefined()
      expect(invite!.body.message_thread_id).toBeUndefined()
      expect(JSON.stringify(invite!.body.reply_markup)).toContain(`"web_app":{"url":"${pvpAppUrl('ru', 'ABC234')}"}`)
    })
  })

  it('falls back to the ordinary chat when topic mode is disabled', async () => {
    const deps = depsFor()
    await withTopicsApi(async (calls) => {
      await routeUpdate('t', update(204, '/start'), deps)
      expect(calls.some((c) => c.method === 'createForumTopic')).toBe(true)
      const welcome = calls.find((c) => c.method === 'sendMessage' && String(c.body.text).includes('Здравствуйте'))
      expect(welcome).toBeDefined()
      expect(welcome!.body.message_thread_id).toBeUndefined()
    }, false)
    expect(await deps.topics!.load(204)).toBeNull()
  })
})

describe('widget queries (phase B2)', () => {
  interface ApiCall {
    method: string
    body: Record<string, unknown>
  }

  async function withWidgetApi<T>(run: (calls: ApiCall[]) => Promise<T>): Promise<T> {
    const calls: ApiCall[] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = String(input).split('/').pop() ?? ''
      const body = readBody(init)
      calls.push({ method, body })
      return new Response(JSON.stringify({ ok: true, result: { message_id: 88 } }), { status: 200 })
    }) as typeof fetch
    try {
      return await run(calls)
    } finally {
      globalThis.fetch = original
    }
  }

  const depsFor = () => ({
    figures: loadFigures(),
    store: new MemorySessionStore(),
    widgets: true,
  })

  const query = (chatId: number, data: string, messageId = 77) => ({
    update_id: 400,
    widget_query: {
      id: 'wq-1',
      data,
      from: { id: chatId, language_code: 'ru' },
      chat: { id: chatId },
      message_id: messageId,
    },
  })

  it('turns a tile tap into a legal placement and refreshes chat_data', async () => {
    const deps = depsFor()
    const figures = loadFigures()
    const session = createSession(301, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 1)!
    session.widgetMessageId = 77
    await deps.store.save(session)

    await withWidgetApi(async (calls) => {
      await routeUpdate('t', query(301, 'p:10:0:0'), deps)
      expect(calls.some((c) => c.method === 'answerWidgetQuery')).toBe(true)
      const edited = calls.find((c) => c.method === 'editMessageWidgetData')
      expect(edited).toBeDefined()
      expect(decodeWidgetState(String(edited!.body.chat_data))?.you[10 * 15 + 0]).toBe('1')
      expect(calls.some((c) => c.method === 'sendMessage' && String(c.body.text).includes('Принято'))).toBe(true)
    })

    const after = await deps.store.load(301)
    expect(after?.you.filled.has(cellKey(10, 0))).toBe(true)
    expect(after?.phase).toBe('you_order')
  })

  it('keeps orientation local to the widget and answers stale taps safely', async () => {
    const deps = depsFor()
    const figures = loadFigures()
    const session = createSession(302, 'ru', figures, 'easy', true)
    session.phase = 'you_place'
    session.pendingForYou = figures.find((f) => f.id === 2)!
    session.widgetMessageId = 77
    await deps.store.save(session)

    await withWidgetApi(async (calls) => {
      await routeUpdate('t', query(302, 'r:2'), deps)
      const edited = calls.find((c) => c.method === 'editMessageWidgetData')
      expect(decodeWidgetState(String(edited!.body.chat_data))?.q).toBe(2)
    })

    await withWidgetApi(async (calls) => {
      await routeUpdate('t', query(302, 'p:10:0:2', 999), deps)
      expect(calls.some((c) => c.method === 'answerWidgetQuery')).toBe(true)
      expect(calls.some((c) => c.method === 'editMessageWidgetData')).toBe(false)
    })
  })
})
