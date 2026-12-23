// PvP win/loss statistics from the canonical `games` table: pure, shared by the
// `tg-pvp` Edge Function and the Dev/Test score panel.
import { describe, expect, it } from 'vitest'
import { pvpRecordFromGames, type PvpOutcomeRow } from '../../src/lib/pvpStats'

const U1 = '11111111-1111-4111-8111-111111111111'
const U2 = '22222222-2222-4222-8222-222222222222'
const U3 = '33333333-3333-4333-8333-333333333333'

const GAMES: PvpOutcomeRow[] = [
  { player_a_id: U1, player_b_id: U2, winner_side: 'A' }, // U1 win, U2 loss
  { player_a_id: U2, player_b_id: U1, winner_side: 'B' }, // U1 win, U2 loss
  { player_a_id: U1, player_b_id: U2, winner_side: 'B' }, // U1 loss, U2 win
  { player_a_id: U1, player_b_id: U2, winner_side: 'draw' }, // ignored
  { player_a_id: U1, player_b_id: U2, winner_side: null }, // ignored
  { player_a_id: U2, player_b_id: U3, winner_side: 'A' }, // U2 win, U3 loss
  { player_a_id: U3, player_b_id: U3, winner_side: 'A' }, // same user both seats: win
  { player_a_id: null, player_b_id: U1, winner_side: 'A' }, // U1 loss
]

describe('pvpRecordFromGames', () => {
  it('counts decisive wins and losses for the requested user only', () => {
    expect(pvpRecordFromGames(GAMES, U1)).toEqual({ wins: 2, losses: 2 })
    expect(pvpRecordFromGames(GAMES, U2)).toEqual({ wins: 2, losses: 2 })
    expect(pvpRecordFromGames(GAMES, U3)).toEqual({ wins: 1, losses: 1 })
  })

  it('returns zeros for a user with no decisive games and for an empty log', () => {
    expect(pvpRecordFromGames(GAMES, '44444444-4444-4444-8444-444444444444')).toEqual({ wins: 0, losses: 0 })
    expect(pvpRecordFromGames([], U1)).toEqual({ wins: 0, losses: 0 })
  })
})
