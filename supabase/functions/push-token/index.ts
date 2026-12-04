// Supabase Edge Function: register/revoke Expo push tokens for the signed-in
// account. The client sends its own Supabase JWT; the service-role key writes
// push_tokens so no RLS insert policy is needed.

import { createClient } from 'jsr:@supabase/supabase-js@2'
import { validatePushTokenBody } from './logic.ts'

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
    const userId = userData.user.id

    const checked = validatePushTokenBody(await req.json().catch(() => null))
    if (!checked.ok) return json({ error: checked.error }, 400)

    const db = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: profile } = await db
      .from('users')
      .select('is_active')
      .eq('id', userId)
      .maybeSingle()
    if (profile?.is_active === false) return json({ error: 'Account is deactivated' }, 403)

    if (checked.value.action === 'register') {
      const { error } = await db.from('push_tokens').upsert({
        user_id: userId,
        token: checked.value.token,
        platform: checked.value.platform,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id,token' })
      if (error) return json({ error: error.message }, 500)
      return json({ ok: true, action: 'register' })
    }

    const { error } = await db.from('push_tokens')
      .delete()
      .eq('user_id', userId)
      .eq('token', checked.value.token)
    if (error) return json({ error: error.message }, 500)
    return json({ ok: true, action: 'revoke' })
  } catch (error) {
    return json({ error: message(error) }, 500)
  }
})
