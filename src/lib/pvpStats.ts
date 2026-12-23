// Shared PvP win/loss statistics derived from the canonical `games` table.
//
// Pure and Deno-compatible so both the `tg-pvp` Edge Function (service role)
// and the web Dev/Test workbench (user's own games via RLS) use the exact same
// counting rule. Only finished `tg_pvp` games with a decisive `winner_side`
// count; draws and games where the user did not play are ignored.

export interface PvpOutcomeRow {
  player_a_id: string | null
  player_b_id: string | null
  winner_side: 'A' | 'B' | 'draw' | null
}

export interface PvpRecord {
  wins: number
  losses: number
}

/**
 * Counts decisive PvP games a user won or lost.
 * Preconditions: `rows` are finished `tg_pvp` games; `userId` is a public.users.id.
 * Postconditions: a game counts as a win when the user's side equals `winner_side`,
 * otherwise as a loss; draws and games not involving the user are ignored.
 * Invariants: pure, never throws, order-independent.
 */
export function pvpRecordFromGames(rows: readonly PvpOutcomeRow[], userId: string): PvpRecord {
  let wins = 0
  let losses = 0
  for (const row of rows) {
    if (row.winner_side !== 'A' && row.winner_side !== 'B') continue
    const side = row.player_a_id === userId ? 'A' : row.player_b_id === userId ? 'B' : null
    if (!side) continue
    if (side === row.winner_side) wins += 1
    else losses += 1
  }
  return { wins, losses }
}
