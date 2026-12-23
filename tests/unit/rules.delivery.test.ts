// Delivery-model tests: the silhouette-transit canon (sub-item 9) and the walk/bend
// canon («будем учить ходить», 21) — Sergey's ruled cases, kept as golden regressions.
// Orientation canon: row A at the BOTTOM, entrance A0, columns 0–14 left-to-right.
import { describe, expect, it } from 'vitest'
import * as rules from '../../src/engine/rules'
import { ROWS, parsePts, rawKit } from './helpers'

const { byId, allSolutions, buildBoard, firstLegal } = rawKit

// This suite guards the DELIVERY model, not the overhang verdict. Some recorded moves
// now read >50 % on one side under the contact-footprint canon (Sergey, 2026-12-04) —
// e.g. opp 24D8E10 hangs D8+D9 off the single support C10 sitting on the opponent's
// F16 at B10: 2 / (1 + 2) = 67 % — so a fair-play-approved verdict counts here, but
// ONLY when the plain verdict failed for exactly that reason.
const legalEitherWay = (cells: [number, number][], board: Set<string>) => {
  const plain = rules.checkPlacement(cells, board, ROWS)
  if (plain.ok) return true
  return plain.needsFairPlay === true && rules.checkPlacement(cells, board, ROWS, true).ok
}

describe('delivery: silhouette transit (rigid sliding from A0)', () => {
  it('F17@17C14A12 «проход в две ячейки» is REJECTED on the report-(3) board', () => {
    const board = buildBoard([[25, '25C10A8']])
    const f16 = byId(16)
    for (let i = 0; i < 4; i++) {
      const cells = rules.computePlacementFromAnchor(f16, i, { r: 9, c: 11 })
      if (rules.checkPlacement(cells, board, ROWS).ok) {
        cells.forEach(([r, c]) => board.add(rules.cellKey(r, c)))
        break
      }
    }
    const { pts } = parsePts('17C14A12')
    const anyLegal = allSolutions(17, pts).some((s) => rules.checkPlacement(s, board, ROWS).ok)
    expect(anyLegal).toBe(false)
  })

  it('blessed T 24C11A12 under the lintel stays LEGAL', () => {
    const f20cells = firstLegal(20, '20A14C12', new Set())
    const board = new Set(f20cells.map(([r, c]) => rules.cellKey(r, c)))
    const t = firstLegal(24, '24C11A12', board)
    expect(t).toBeDefined()
  })

  it('the easy-game replayable moves all stay LEGAL', () => {
    const easyTurns: [string, number, string][] = [
      ['opp', 16, '16B11'], ['you', 14, '14B13A14'], ['opp', 11, '11C5A7'], ['you', 3, '03D14B14'],
      ['opp', 20, '20A4C2'], ['you', 6, '06B12A11'], ['opp', 24, '24D8E10'], ['you', 8, '08A8B10'],
      ['you', 18, '18A5C7'], ['you', 12, '12A3B5'],
    ]
    const boards: Record<string, Set<string>> = { opp: new Set(), you: new Set() }
    for (const [who, figId, n] of easyTurns) {
      const { pts } = parsePts(n)
      const sol = allSolutions(figId, pts).find((s) => legalEitherWay(s, boards[who]))
      expect(sol, `${who} ${n} must stay legal`).toBeDefined()
      sol!.forEach(([r, c]) => boards[who].add(rules.cellKey(r, c)))
    }
  })

  it('report (3): the other four moves stay LEGAL', () => {
    const opp = new Set<string>()
    for (const [figId, n] of [[25, '25C10A8'], [16, '16B11']] as const) {
        const sol = firstLegal(figId, n, opp)
      sol.forEach(([r, c]) => opp.add(rules.cellKey(r, c)))
    }
    const you = new Set<string>()
    for (const [figId, n] of [[23, '23B11A9'], [3, '03A11A13']] as const) {
      const sol = firstLegal(figId, n, you)
      sol.forEach(([r, c]) => you.add(rules.cellKey(r, c)))
    }
    expect(opp.size).toBeGreaterThan(0)
    expect(you.size).toBeGreaterThan(0)
  })

  it('F11@11C5A7 — the W-staircase slides through a 2-wide stepped pocket (report 15:26)', () => {
    const board = buildBoard([
      [24, '24C13A14'], [26, '26A11B8'], [12, '12A3B5'], [6, '06C11B12'], [25, '25E10C12'],
    ])
    const placed = firstLegal(11, '11C5A7', board)
    expect(placed).toBeDefined()
  })

  it('F04@04D13A13 and the report-(15) wall case hold the descent-only bend canon', () => {
    const r9 = buildBoard([
      [10, '10A10C12'], [21, '21B10A8'], [20, '20C8A6'], [14, '14A5B4'], [27, '27D7C4'],
      [25, '25F6D8'], [11, '11C2A4'], [5, '05E14A14'], [13, '13E11C10'], [19, '19F5D3'],
      [17, '17A2C0'], [16, '16H6'], [26, '26D9G10'], [18, '18F14H12'], [23, '23H13J12'],
      [12, '12F1D2'],
    ])
    expect(rules.checkPlacement(firstLegal(4, '04D13A13', r9), r9, ROWS).ok).toBe(true)
  })

  it('F09@09C2E3 behind the 4-tall col-1 wall is REJECTED (walls cannot be penetrated)', () => {
    const r15 = buildBoard([
      [11, '11C10A12'], [19, '19C5A7'], [27, '27B3A0'], [17, '17A10C8'], [24, '24B7D6'],
      [10, '10C0E2'], [25, '25F12D10'], [5, '05E4A4'], [16, '16G4'],
    ])
    // The canon check is the FORWARD binding (dot1 = first point); mirrored bindings of
    // the ambiguous pair are not the placement Sergey logged (strict dot-order canon).
    const { pts } = parsePts('09C2E3')
    const forward = allSolutions(9, pts)[0]
    expect(rules.checkPlacement(forward, r15, ROWS).ok).toBe(false)
  })

  it('06B10A11 — the system-of-threes descent into the 5-deep well is LEGAL (report 16)', () => {
    const r16 = buildBoard([
      [13, '13B12A14'], [7, '07D12C13'], [15, '15A8B6'], [10, '10A4C6'], [5, '05A9E9'], [14, '14C8B7'],
    ])
    expect(rules.checkPlacement(firstLegal(6, '06B10A11', r16), r16, ROWS).ok).toBe(true)
  })

  it('44a notch bridge: F25@25H1F3 hovers over the E2 notch of a 4-cell step — REJECTED', () => {
    const r11 = buildBoard([
      [21, '21B11A9'], [12, '12A7B9'], [10, '10B6D8'], [16, '16B2'], [20, '20D10B12'],
      [27, '27F5C6'], [18, '18C3E1'],
    ])
    const { pts } = parsePts('25H1F3')
    const rejected = allSolutions(25, pts).every((s) => !rules.checkPlacement(s, r11, ROWS).ok)
    expect(rejected).toBe(true)
  })

  it('walk canon: 25G11E13 seats on unclimbable 4–5-cell pillars — REJECTED (re-ruling pending)', () => {
    const r6 = buildBoard([
      [12, '12C13A14'], [7, '07B8A9'], [15, '15A7B5'], [22, '22B6D7'], [14, '14B12A13'],
      [1, '01A10'], [18, '18E12C14'],
    ])
    const { pts } = parsePts('25G11E13')
    const rejected = allSolutions(25, pts).every((s) => !rules.checkPlacement(s, r6, ROWS).ok)
    expect(rejected).toBe(true)
  })

  it('F05@D14-H14 — the 5-cell bar cannot be lowered into a 1-wide right-edge shaft (rules 04/05)', () => {
    // Sergey's Snap113/Snap114 pair: before the request column 14 had a clear
    // D14-H14 shaft; the engine rotated F05 upright and dropped it in there.
    // Rule 04 (пронос): the loader must physically carry and hold the cargo;
    // Rule 05 (габариты): the narrowest orientation only sets the MINIMAL
    // corridor width — it does not license a rigid 5-cell bar to turn inside it.
    const rows = [
      '...............', // A
      '...............', // B
      '.............B.', // C
      '.........B.B.B.', // D
      '.........BBBBB.', // E
      '.....BB..BBBBB.', // F
      '......B.BBBXB..', // G
      '.B..B.BBBBXBBB.', // H
      'BB..BBBBBBXXBBB', // I
      '.B.BBBBBBBXBBBB', // J
      'BBBBBBBBXXXXBBB', // K
    ]
    const board = new Set<string>()
    rows.forEach((line, r) => [...line].forEach((ch, c) => {
      if (ch === 'B') board.add(rules.cellKey(r, c))
    }))
    const cells: [number, number][] = [[3, 14], [4, 14], [5, 14], [6, 14], [7, 14]]
    const outcome = rules.checkPlacement(cells, board, ROWS)
    expect(outcome.ok).toBe(false)
    expect(outcome.reason).toMatch(/Cargo can’t reach this spot/)
    expect(rules.deliveryReachable(board, ROWS, cells)).toBe(false)
  })
})

// Sergey's rulings after the first real two-player PvP game (2026-12-22).
describe('first PvP game canon corrections (2026-12-22)', () => {
  // Fair play: «вопроса про fair play не должно быть вообще. 50% на опоре — ход
  // принимается». A 2x2 square half on a ledge (col 4 on G4) and half over air (col 3
  // over G3) reads 50 % by column-counting footprint → legal, no fair-play ask.
  // Checked on the exact side-B board before seq 45 of game a13322e5… .
  it('F07 @ 07H3I4 (2x2 square, 1 support column + 1 hanging column) is 50 % — LEGAL, no fair play', () => {
    const board = buildBoard([
      [13, '13B12A14'], [12, '12D13B14'], [16, '16B8'], [22, '22A7B5'], [25, '25A3C5'],
      [27, '27A12D11'], [21, '21B3A1'], [20, '20D8B10'], [11, '11F14D12'], [26, '26D6E3'],
      [10, '10B0D2'], [5, '05G14K14'], [8, '08C7E6'], [17, '17H13F11'], [24, '24E8F10'],
      [18, '18F7H9'], [1, '01C0'], [19, '19E2G4'], [15, '15G12H10'], [23, '23G7F5'],
      [6, '06I12J13'], [2, '02K13K12'],
    ])
    const cells: [number, number][] = [[3, 3], [3, 4], [2, 3], [2, 4]]
    expect(rules.overhangRatio(cells, board, ROWS)).toBeCloseTo(0.5, 5)
    const res = rules.checkPlacement(cells, board, ROWS)
    expect(res.ok).toBe(true)
    expect(res.needsFairPlay).toBeUndefined()
  })

  // 44a notch: «Выемка в сплошной ступени >3-х ячеек не считается опорой для
  // преодоления всей ступени. Но здесь нет ступени». F04's horizontal bar rests on the
  // row-H shelf (H5/H6/H8) with only I7 over the 1-cell H7 pocket — a horizontal
  // pocket, not a vertical-wall notch being bridged over. Checked on the exact side-B
  // board before seq 47 of the same game: 04I5I8..04I7I10 were falsely rejected.
  it('F04 @ 04I5I8 (1-cell horizontal shelf pocket H7, no air gap) is LEGAL (44a)', () => {
    const cellsOf = (notation: string) => {
      const p = rules.parseNotation(notation, ROWS)
      if ('error' in p) throw new Error(p.error)
      const fig = byId(p.figureId)
      const cs = p.points.length === 1
        ? rules.computePlacementFromAnchor(fig as any, 0, p.points[0])
        : rules.computePlacementFromDots(fig as any, p.points)
      return cs!
    }
    const board = new Set<string>()
    for (const notation of [
      '13B12A14', '12D13B14', '16B8', '22A7B5', '25A3C5', '27A12D11', '21B3A1',
      '20D8B10', '11F14D12', '26D6E3', '10B0D2', '05G14K14', '08C7E6', '17H13F11',
      '24E8F10', '18F7H9', '01C0', '19E2G4', '15G12H10', '23G7F5', '06I12J13',
      '02K13K12', '07H3I4', '01G4',
    ]) {
      for (const [r, c] of cellsOf(notation)) board.add(rules.cellKey(r, c))
    }
    for (const notation of ['04I5I8', '04I6I9', '04I7I10', '04I8I11', '04I11I8']) {
      expect(rules.checkPlacement(cellsOf(notation), board, ROWS).ok, notation).toBe(true)
    }
  })
})
