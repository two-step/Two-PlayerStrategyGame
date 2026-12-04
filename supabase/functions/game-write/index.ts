// Supabase Edge Function: server-side write gateway for PuzzleStow games.
//
// The browser has NO INSERT/UPDATE policies on games/moves/fair_play_confirmations.
// Every write goes through this function with the service-role key, which never
// leaves the server. This function checks JWT, participation and payload shape,
// then executes rules 44a-h through rulesCheck.ts and recomputes derived fields.

import { createClient } from 'jsr:@supabase/supabase-js@2'
import {
  buildSnapshot,
  validateCreateGame,
  validateFairPlayResponse,
  validateFinishGame,
  validateSubmitMove,
  type GameRow,
  type SnapshotMove,
} from './logic.ts'
import { checkMoveAgainstLog } from './rulesCheck.ts'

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

async function loadGame(db: ReturnType<typeof createClient>, gameId: unknown): Promise<GameRow | null> {
  if (typeof gameId !== 'string') return null
  const { data, error } = await db
    .from('games')
    .select('id, status, player_a_id, player_b_id, mode, container_rows')
    .eq('id', gameId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data as GameRow | null
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !anonKey || !serviceKey) return json({ error: 'Function is not configured' }, 500)

    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
    if (!token) return json({ error: 'Missing bearer token' }, 401)

    const authClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: userData, error: authError } = await authClient.auth.getUser(token)
    if (authError || !userData.user) return json({ error: 'Invalid token' }, 401)
    const callerId = userData.user.id

    const db = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: profile } = await db
      .from('users')
      .select('role, is_active')
      .eq('id', callerId)
      .maybeSingle()
    if (profile?.is_active === false) return json({ error: 'Account is deactivated' }, 403)
    const isAdmin = profile?.role === 'Administrator'

    const body = await req.json() as Record<string, unknown> | null
    if (!body || typeof body !== 'object') return json({ error: 'Body must be a JSON object' }, 400)

    if (body.action === 'create_game') {
      const checked = validateCreateGame(body, callerId, isAdmin)
      if (!checked.ok) return json({ error: checked.error }, 400)
      const { data, error } = await db
        .from('games')
        .insert({
          mode: checked.value.mode,
          container_rows: checked.value.container_rows,
          player_a_id: checked.value.player_a_id,
          player_b_id: checked.value.player_b_id,
          state_snapshot: buildSnapshot([]),
        })
        .select('*')
        .single()
      if (error) return json({ error: error.message }, 400)
      return json({ game: data })
    }

    if (body.action === 'submit_move') {
      const game = await loadGame(db, body.game_id)
      if (!game) return json({ error: 'Game not found' }, 404)
      const { data: existing, error: readError } = await db
        .from('moves')
        .select('sequence_no, side, requested_by_side, figure_id, orientation, notation, overhang_ratio, status, closed_rows')
        .eq('game_id', game.id)
        .order('sequence_no')
      if (readError) return json({ error: readError.message }, 500)
      const rows = (existing ?? []) as SnapshotMove[]
      const maxSequence = rows.length > 0 ? Math.max(...rows.map((m) => m.sequence_no)) : 0
      const checked = validateSubmitMove(body, game, callerId, isAdmin, maxSequence)
      if (!checked.ok) return json({ error: checked.error }, 400)

      // Payload shape passed; now recompute legality and derived fields on the
      // server. Client-supplied overhang / closed_rows are deliberately ignored.
      const rules = checkMoveAgainstLog(rows, checked.value, game.container_rows)
      if (!rules.ok) return json({ error: rules.error }, 400)
      const authoritative = {
        ...checked.value,
        status: rules.status,
        overhang_ratio: rules.overhang_ratio,
        closed_rows: rules.closed_rows,
      }

      const { data: move, error: insertError } = await db
        .from('moves')
        .insert({
          game_id: authoritative.game_id,
          sequence_no: authoritative.sequence_no,
          side: authoritative.side,
          requested_by_side: authoritative.requested_by_side,
          figure_id: authoritative.figure_id,
          orientation: authoritative.orientation,
          notation: authoritative.notation,
          overhang_ratio: authoritative.overhang_ratio,
          status: authoritative.status,
          closed_rows: authoritative.closed_rows,
          duration_ms: authoritative.duration_ms,
        })
        .select('*')
        .single()
      if (insertError) return json({ error: insertError.message }, 400)

      if (move.status === 'pending_fair_play') {
        const { error: fairPlayError } = await db
          .from('fair_play_confirmations')
          .insert({ move_id: move.id, status: 'pending' })
        if (fairPlayError) return json({ error: `Move stored, but confirmation failed: ${fairPlayError.message}` }, 500)
      }

      const snapshot = buildSnapshot([...rows, { ...authoritative, status: move.status, closed_rows: authoritative.closed_rows }], new Date().toISOString())
      const { error: snapshotError } = await db
        .from('games')
        .update({ state_snapshot: snapshot })
        .eq('id', game.id)
      if (snapshotError) return json({ error: `Move stored, but snapshot update failed: ${snapshotError.message}` }, 500)
      return json({ move, snapshot })
    }

    if (body.action === 'finish_game') {
      const game = await loadGame(db, body.game_id)
      if (!game) return json({ error: 'Game not found' }, 404)
      const checked = validateFinishGame(body, game, callerId, isAdmin)
      if (!checked.ok) return json({ error: checked.error }, 400)
      const { data, error } = await db
        .from('games')
        .update({
          status: 'finished',
          winner_side: checked.value.winner_side,
          score_a: checked.value.score_a,
          score_b: checked.value.score_b,
          ended_at: new Date().toISOString(),
        })
        .eq('id', game.id)
        .select('*')
        .single()
      if (error) return json({ error: error.message }, 400)
      return json({ game: data, reason: checked.value.reason })
    }

    if (body.action === 'respond_fair_play') {
      const { data: confirmation, error: readError } = await db
        .from('fair_play_confirmations')
        .select('id, move_id, status, player_a_approved_at, player_b_approved_at')
        .eq('id', body.confirmation_id)
        .maybeSingle()
      if (readError) return json({ error: readError.message }, 500)
      if (!confirmation) return json({ error: 'Confirmation not found' }, 404)
      if (confirmation.status !== 'pending') return json({ error: 'Fair play confirmation is already closed' }, 400)
      const { data: move, error: moveError } = await db
        .from('moves')
        .select('id, game_id, status')
        .eq('id', confirmation.move_id)
        .maybeSingle()
      if (moveError || !move) return json({ error: 'Move for this confirmation was not found' }, 404)
      const game = await loadGame(db, move.game_id)
      if (!game) return json({ error: 'Game not found' }, 404)
      const checked = validateFairPlayResponse(body, game, callerId, isAdmin)
      if (!checked.ok) return json({ error: checked.error }, 400)

      const now = new Date().toISOString()
      const approve = checked.value.decision === 'approve'
      const otherSideApproved = checked.value.side === 'A'
        ? confirmation.player_b_approved_at !== null
        : confirmation.player_a_approved_at !== null
      const patch: Record<string, unknown> = {
        [checked.value.side === 'A' ? 'player_a_approved_at' : 'player_b_approved_at']: now,
      }
      if (!approve) patch.status = 'declined'
      else if (otherSideApproved) patch.status = 'approved'

      const { data, error } = await db
        .from('fair_play_confirmations')
        .update(patch)
        .eq('id', confirmation.id)
        .select('*')
        .single()
      if (error) return json({ error: error.message }, 400)

      // Only two approvals land the cargo; one decline returns it to the shipper.
      // A half-approved move stays pending and still does not affect the board.
      let moveStatus: string = move.status
      if (!approve || patch.status === 'approved') {
        moveStatus = approve ? 'valid' : 'rejected'
        const { error: moveUpdateError } = await db
          .from('moves')
          .update({ status: moveStatus })
          .eq('id', confirmation.move_id)
        if (moveUpdateError) return json({ error: moveUpdateError.message }, 500)

        const { data: allMoves, error: movesError } = await db
          .from('moves')
          .select('sequence_no, side, requested_by_side, figure_id, orientation, notation, overhang_ratio, status, closed_rows')
          .eq('game_id', game.id)
          .order('sequence_no')
        if (movesError) return json({ error: movesError.message }, 500)
        const snapshot = buildSnapshot((allMoves ?? []) as SnapshotMove[], now)
        const { error: snapshotError } = await db
          .from('games')
          .update({ state_snapshot: snapshot })
          .eq('id', game.id)
        if (snapshotError) return json({ error: `Move stored, but snapshot update failed: ${snapshotError.message}` }, 500)
        return json({ confirmation: data, move_status: moveStatus, snapshot })
      }
      return json({ confirmation: data, move_status: moveStatus })
    }

    return json({ error: 'Unsupported action' }, 400)
  } catch (error) {
    return json({ error: message(error) }, 500)
  }
})
