// Supabase Edge Function: Telegram Mini App PvP (`tg-pvp`).
//
// Two Telegram users play one shared PvP game; extra users join by the same
// invite code as read-only spectators. Authentication is Telegram.WebApp
// initData (HMAC with BOT_TOKEN), not a Supabase JWT — `verify_jwt = false` in
// config.toml is intentional. Every write goes through the service-role key;
// the client never touches games/moves directly (RLS has no write policies).
//
// Actions (POST JSON `{ initData, action, ... }`):
//   create              → new waiting game, caller = player A, returns code
//   join { code }       → second player becomes B; a full game → spectator
//   state { gameId }    → current derived state (polling), player or spectator
//   order { gameId, figureId }        → request a figure for the opponent
//   place { gameId, notation }        → place the pending figure (or ask fair play)
//   pass { gameId }                   → placer admits no legal spot and loses
//   respond_fair_play { gameId, decision: 'approve'|'decline' }
//
// Move legality and all derived numbers come from logic.ts → src/engine/rules.ts.

import { createClient } from 'jsr:@supabase/supabase-js@2'
import {
  PVP_MODE,
  PVP_ROWS,
  buildReviewBundle,
  buildSnapshot,
  deriveState,
  inviteCodeFromBytes,
  normalizeInviteCode,
  planFairPlay,
  planOrder,
  planPass,
  planPlacement,
  sideOf,
  validateInitData,
  type GamePatch,
  type MiniAppUser,
  type PvpGameRow,
  type PvpMoveRow,
} from './logic.ts'
import { byteaHexToDataUrl } from '../../../src/lib/playerIdentity.ts'
import { pvpRecordFromGames, type PvpOutcomeRow } from '../../../src/lib/pvpStats.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Unexpected error'
}

function errorCode(error: unknown): string | undefined {
  return (error as { code?: string } | null)?.code
}

function telegramUserEmail(id: number): string {
  return `telegram-${id}@users.puzzlestow.local`
}

function safeTelegramName(user: MiniAppUser): string {
  const full = `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim()
  return full || user.username || `Telegram ${user.id}`
}

/** Same account identity as telegram-auth: one users row per Telegram id. */
async function findOrCreateUser(
  db: ReturnType<typeof createClient>,
  user: MiniAppUser,
): Promise<{ id: string }> {
  const email = telegramUserEmail(user.id)
  const { data: linked } = await db
    .from('users')
    .select('id')
    .eq('telegram_id', user.id)
    .maybeSingle()
  if (linked?.id) return { id: linked.id as string }

  const metadata = {
    name: safeTelegramName(user),
    telegram_id: user.id,
    provider: 'telegram',
    agreed_to_terms_at: new Date().toISOString(),
  }
  const { data: created, error: createError } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: metadata,
  })
  if (created?.user) {
    await db.from('users').update({ telegram_id: user.id }).eq('id', created.user.id)
    return { id: created.user.id }
  }

  // A previous attempt may have created the Auth user without linking the profile.
  if (!createError?.message.includes('already registered')) {
    throw new Error(createError?.message ?? 'createUser failed')
  }
  let page = 1
  while (page <= 20) {
    const { data: listed } = await db.auth.admin.listUsers({ page, perPage: 200 })
    const match = listed?.users?.find((candidate) => candidate.email === email)
    if (match) {
      await db.auth.admin.updateUserById(match.id, { user_metadata: metadata })
      await db.from('users').update({ telegram_id: user.id }).eq('id', match.id)
      return { id: match.id }
    }
    if (!listed?.users?.length) break
    page += 1
  }
  throw new Error('Telegram account could not be linked')
}

async function loadGame(db: ReturnType<typeof createClient>, gameId: unknown): Promise<PvpGameRow | null> {
  if (typeof gameId !== 'string' || gameId.length === 0) return null
  const { data, error } = await db.from('games').select('*').eq('id', gameId).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as PvpGameRow | null) ?? null
}

async function loadMoves(db: ReturnType<typeof createClient>, gameId: string): Promise<PvpMoveRow[]> {
  const { data, error } = await db
    .from('moves')
    .select('id, sequence_no, side, requested_by_side, figure_id, orientation, notation, overhang_ratio, status, closed_rows, created_at')
    .eq('game_id', gameId)
    .order('sequence_no')
  if (error) throw new Error(error.message)
  return (data ?? []) as PvpMoveRow[]
}

interface PlayerInfo {
  name: string
  telegramId: number | null
  avatarUrl: string | null
  qualification: string | null
  wins: number
  losses: number
}

async function loadPlayers(
  db: ReturnType<typeof createClient>,
  game: PvpGameRow,
): Promise<{ A: PlayerInfo | null; B: PlayerInfo | null }> {
  const ids = [game.player_a_id, game.player_b_id].filter((id): id is string => Boolean(id))
  if (ids.length === 0) return { A: null, B: null }
  const { data } = await db
    .from('users')
    .select('id, name, nickname, use_nickname, telegram_id, avatar, avatar_content_type, game_qualification')
    .in('id', ids)
  const rows = (data ?? []) as {
    id: string
    name: string | null
    nickname: string | null
    use_nickname: boolean | null
    telegram_id: number | null
    avatar: string | null
    avatar_content_type: string | null
    game_qualification: string | null
  }[]

  // Decisive finished PvP games for these two players. Service role bypasses RLS.
  const { data: finished } = await db
    .from('games')
    .select('player_a_id, player_b_id, winner_side')
    .eq('mode', PVP_MODE)
    .eq('status', 'finished')
    .or(`player_a_id.in.(${ids.join(',')}),player_b_id.in.(${ids.join(',')})`)
  const outcomeRows = ((finished ?? []) as PvpOutcomeRow[]).filter(
    (row) => row.winner_side === 'A' || row.winner_side === 'B',
  )

  const info = (id: string | null): PlayerInfo | null => {
    if (!id) return null
    const row = rows.find((r) => r.id === id)
    if (!row) return null
    const name = row.use_nickname && row.nickname ? row.nickname : (row.name ?? 'Player')
    const record = pvpRecordFromGames(outcomeRows, id)
    return {
      name,
      telegramId: row.telegram_id ?? null,
      avatarUrl: byteaHexToDataUrl(row.avatar, row.avatar_content_type),
      qualification: row.game_qualification ?? null,
      wins: record.wins,
      losses: record.losses,
    }
  }
  return { A: info(game.player_a_id), B: info(game.player_b_id) }
}

async function respond(
  db: ReturnType<typeof createClient>,
  gameId: string,
  callerId: string,
): Promise<Response> {
  const game = await loadGame(db, gameId)
  if (!game) return json({ error: 'Game not found' }, 404)
  const moves = await loadMoves(db, game.id)
  const state = deriveState(game, moves)
  const side = sideOf(game, callerId)
  const players = await loadPlayers(db, game)
  const { count } = await db
    .from('tg_pvp_spectators')
    .select('game_id', { count: 'exact', head: true })
    .eq('game_id', game.id)
  return json({
    role: side ? 'player' : 'spectator',
    side,
    state,
    players,
    spectators: count ?? 0,
  })
}

function withEndedAt(patch: GamePatch): Record<string, unknown> {
  const out: Record<string, unknown> = { ...patch }
  if (patch.status === 'finished') out.ended_at = new Date().toISOString()
  return out
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const botToken = Deno.env.get('BOT_TOKEN') ?? Deno.env.get('TELEGRAM_BOT_TOKEN')
    if (!url || !serviceKey || !botToken) return json({ error: 'Function is not configured' }, 500)

    const body = await req.json().catch(() => null) as Record<string, unknown> | null
    if (!body || typeof body !== 'object') return json({ error: 'Body must be a JSON object' }, 400)

    const checked = await validateInitData(body.initData, botToken)
    if (!checked.ok || !checked.user) return json({ error: checked.error ?? 'Invalid Telegram initData' }, 401)

    const db = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const account = await findOrCreateUser(db, checked.user)
    const callerId = account.id
    const { data: profile } = await db
      .from('users')
      .select('is_active')
      .eq('id', callerId)
      .maybeSingle()
    if (profile?.is_active === false) return json({ error: 'Account is deactivated' }, 403)

    const action = body.action

    if (action === 'create') {
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const bytes = crypto.getRandomValues(new Uint8Array(6))
        const code = inviteCodeFromBytes(bytes)
        const { data: created, error } = await db
          .from('games')
          .insert({
            mode: PVP_MODE,
            container_rows: PVP_ROWS,
            status: 'waiting',
            player_a_id: callerId,
            player_b_id: null,
            invite_code: code,
            turn_side: null,
            state_snapshot: buildSnapshot([]),
          })
          .select('id')
          .single()
        if (!error && created?.id) return respond(db, created.id as string, callerId)
        if (errorCode(error) !== '23505') return json({ error: error?.message ?? 'Could not create the game' }, 500)
      }
      return json({ error: 'Could not allocate an invite code, try again' }, 503)
    }

    if (action === 'join') {
      const code = normalizeInviteCode(body.code)
      if (!code) return json({ error: 'Invalid code' }, 400)
      const { data: found, error: findError } = await db
        .from('games')
        .select('*')
        .eq('invite_code', code)
        .eq('mode', PVP_MODE)
        .maybeSingle()
      if (findError) return json({ error: findError.message }, 500)
      const game = found as PvpGameRow | null
      if (!game) return json({ error: 'Game not found' }, 404)

      const side = sideOf(game, callerId)
      if (!side && game.status === 'waiting' && game.player_b_id === null) {
        // First non-participant to enter a waiting game becomes player B. The
        // guarded update is also the tie-breaker: a second simultaneous join
        // affects 0 rows and must fall through to the spectator seat below.
        const { data: taken, error: joinError } = await db
          .from('games')
          .update({ player_b_id: callerId, status: 'active', turn_side: 'A', started_at: new Date().toISOString() })
          .eq('id', game.id)
          .eq('status', 'waiting')
          .is('player_b_id', null)
          .select('id')
        if (joinError) return json({ error: joinError.message }, 500)
        if (taken && taken.length > 0) return respond(db, game.id, callerId)
      }
      if (!side) {
        // Full (or finished) game → read-only spectator seat.
        const { error: spectatorError } = await db
          .from('tg_pvp_spectators')
          .upsert({ game_id: game.id, user_id: callerId }, { onConflict: 'game_id,user_id', ignoreDuplicates: true })
        if (spectatorError) return json({ error: spectatorError.message }, 500)
      }
      return respond(db, game.id, callerId)
    }

    if (action === 'state') {
      const game = await loadGame(db, body.gameId)
      if (!game) return json({ error: 'Game not found' }, 404)
      const side = sideOf(game, callerId)
      if (!side) {
        const { data: seat } = await db
          .from('tg_pvp_spectators')
          .select('game_id')
          .eq('game_id', game.id)
          .eq('user_id', callerId)
          .maybeSingle()
        if (!seat) return json({ error: 'Join the game first' }, 403)
      }
      return respond(db, game.id, callerId)
    }

    // Canonical review bundle (intermediate or final) for restoring this state
    // and reviewing on the site with continuation / replacement of moves.
    if (action === 'review') {
      const game = await loadGame(db, body.gameId)
      if (!game) return json({ error: 'Game not found' }, 404)
      const side = sideOf(game, callerId)
      if (!side) {
        const { data: seat } = await db
          .from('tg_pvp_spectators')
          .select('game_id')
          .eq('game_id', game.id)
          .eq('user_id', callerId)
          .maybeSingle()
        if (!seat) return json({ error: 'Join the game first' }, 403)
      }
      const moves = await loadMoves(db, game.id)
      const bundle = buildReviewBundle(game, moves)
      if (!bundle) return json({ error: 'No moves recorded yet' }, 404)
      return json({ bundle })
    }

    if (action === 'order') {
      const game = await loadGame(db, body.gameId)
      if (!game) return json({ error: 'Game not found' }, 404)
      const side = sideOf(game, callerId)
      if (!side) return json({ error: 'Only players can move' }, 403)
      const moves = await loadMoves(db, game.id)
      const figureId = typeof body.figureId === 'number' ? body.figureId : Number(body.figureId)
      const plan = planOrder(game, moves, side, figureId)
      if (!plan.ok) return json({ error: plan.error }, 400)

      const { data: updated, error } = await db
        .from('games')
        .update(plan.patch)
        .eq('id', game.id)
        .eq('status', 'active')
        .eq('turn_side', side)
        .is('pending_figure_id', null)
        .is('pending_fair_play_move_id', null)
        .select('id')
      if (error) return json({ error: error.message }, 500)
      if (!updated || updated.length === 0) return json({ error: 'Turn already changed — refresh the board' }, 409)
      return respond(db, game.id, callerId)
    }

    if (action === 'place') {
      const game = await loadGame(db, body.gameId)
      if (!game) return json({ error: 'Game not found' }, 404)
      const side = sideOf(game, callerId)
      if (!side) return json({ error: 'Only players can move' }, 403)
      const moves = await loadMoves(db, game.id)
      const durationMs = typeof body.durationMs === 'number' && Number.isFinite(body.durationMs) && body.durationMs >= 0
        ? Math.round(body.durationMs)
        : null
      const plan = planPlacement(game, moves, side, body.notation as string, durationMs)
      if (!plan.ok) return json({ error: plan.error }, 400)

      const now = new Date().toISOString()
      const { data: inserted, error: insertError } = await db
        .from('moves')
        .insert({ game_id: game.id, ...plan.move })
        .select('id')
        .single()
      if (insertError || !inserted?.id) {
        if (errorCode(insertError) === '23505') return json({ error: 'Turn already changed — refresh the board' }, 409)
        return json({ error: insertError?.message ?? 'Could not store the move' }, 500)
      }
      const moveId = inserted.id as string
      const allMoves: PvpMoveRow[] = [...moves, { id: moveId, ...plan.move, created_at: now }]

      // Keep the confirmation row in the same logical transaction as the move:
      // write it before advancing the game, and roll it back together with the
      // move if the guarded game update loses a concurrent-turn race.
      if (plan.kind === 'fair_play') {
        const { error: fpError } = await db.from('fair_play_confirmations').insert({
          move_id: moveId,
          status: 'pending',
          [side === 'A' ? 'player_a_approved_at' : 'player_b_approved_at']: now,
        })
        if (fpError) {
          await db.from('moves').delete().eq('id', moveId)
          return json({ error: `Fair-play confirmation failed: ${fpError.message}` }, 500)
        }
      }

      const patch: Record<string, unknown> = { ...withEndedAt(plan.patch), state_snapshot: buildSnapshot(allMoves, now, game) }
      if (plan.kind === 'fair_play') patch.pending_fair_play_move_id = moveId

      const { data: updated, error: updateError } = await db
        .from('games')
        .update(patch)
        .eq('id', game.id)
        .eq('status', 'active')
        .eq('turn_side', side)
        .eq('pending_figure_id', plan.move.figure_id)
        .is('pending_fair_play_move_id', null)
        .select('id')
      if (updateError || !updated || updated.length === 0) {
        if (plan.kind === 'fair_play') {
          await db.from('fair_play_confirmations').delete().eq('move_id', moveId)
        }
        await db.from('moves').delete().eq('id', moveId)
        if (updateError) return json({ error: updateError.message }, 500)
        return json({ error: 'Turn already changed — refresh the board' }, 409)
      }

      return respond(db, game.id, callerId)
    }

    if (action === 'pass') {
      const game = await loadGame(db, body.gameId)
      if (!game) return json({ error: 'Game not found' }, 404)
      const side = sideOf(game, callerId)
      if (!side) return json({ error: 'Only players can move' }, 403)
      const moves = await loadMoves(db, game.id)
      const plan = planPass(game, moves, side)
      if (!plan.ok) return json({ error: plan.error }, 400)
      const { data: updated, error } = await db
        .from('games')
        .update(withEndedAt(plan.patch))
        .eq('id', game.id)
        .eq('status', 'active')
        .eq('turn_side', side)
        .eq('pending_side', side)
        .not('pending_figure_id', 'is', null)
        .is('pending_fair_play_move_id', null)
        .select('id')
      if (error) return json({ error: error.message }, 500)
      if (!updated || updated.length === 0) return json({ error: 'Turn already changed — refresh the board' }, 409)
      return respond(db, game.id, callerId)
    }

    if (action === 'respond_fair_play') {
      const game = await loadGame(db, body.gameId)
      if (!game) return json({ error: 'Game not found' }, 404)
      const side = sideOf(game, callerId)
      if (!side) return json({ error: 'Only players can move' }, 403)
      const decision = body.decision === 'approve' || body.decision === 'decline' ? body.decision : null
      if (!decision) return json({ error: 'decision must be approve or decline' }, 400)
      const moves = await loadMoves(db, game.id)
      const plan = planFairPlay(game, moves, side, decision)
      if (!plan.ok) return json({ error: plan.error }, 400)

      const now = new Date().toISOString()
      const nextMoves = moves.map((m) => (m.id === plan.moveId ? { ...m, status: plan.moveStatus } : m))
      const patch: Record<string, unknown> = {
        ...withEndedAt(plan.patch),
        state_snapshot: buildSnapshot(nextMoves, now, game),
      }
      const { data: updated, error: updateError } = await db
        .from('games')
        .update(patch)
        .eq('id', game.id)
        .eq('status', 'active')
        .eq('turn_side', side)
        .eq('pending_fair_play_move_id', plan.moveId)
        .select('id')
      if (updateError) return json({ error: updateError.message }, 500)
      if (!updated || updated.length === 0) return json({ error: 'Turn already changed — refresh the board' }, 409)

      const { error: moveError } = await db
        .from('moves')
        .update({ status: plan.moveStatus })
        .eq('id', plan.moveId)
        .eq('status', 'pending_fair_play')
      if (moveError) return json({ error: moveError.message }, 500)

      const { error: confirmError } = await db
        .from('fair_play_confirmations')
        .update({
          status: plan.confirmationStatus,
          [side === 'A' ? 'player_a_approved_at' : 'player_b_approved_at']: now,
        })
        .eq('move_id', plan.moveId)
      if (confirmError) return json({ error: confirmError.message }, 500)

      return respond(db, game.id, callerId)
    }

    return json({ error: 'Unsupported action' }, 400)
  } catch (error) {
    return json({ error: message(error) }, 500)
  }
})
