// Short-lived relay for Telegram Login Widget payloads.
//
// Android Chrome Custom Tabs do not reliably open the app via mobile:// or
// exp:// links. The web return page stores the signed Telegram fields here
// under a random code; the app polls the same code after the tab closes and
// exchanges the fields through `telegram-auth` as usual.
//
// verify_jwt=false: both caller and receiver are anonymous at this point.
// The code is a 128-bit random value and the row is deleted on first read.

import { createClient } from 'jsr:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const CODE = /^[A-Za-z0-9_-]{16,128}$/
const FIELDS = ['id', 'first_name', 'last_name', 'username', 'photo_url', 'auth_date', 'hash'] as const
const MAX_AGE_SECONDS = 15 * 60

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function cleanPayload(input: unknown): Record<string, string> | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null
  const raw = input as Record<string, unknown>
  const payload: Record<string, string> = {}
  for (const field of FIELDS) {
    const value = raw[field]
    if (typeof value === 'string' || typeof value === 'number') payload[field] = String(value)
  }
  return payload.id && payload.hash && payload.auth_date ? payload : null
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceKey) return json({ error: 'Function is not configured' }, 500)

  const body = await req.json().catch(() => null) as Record<string, unknown> | null
  if (!body || typeof body.code !== 'string' || !CODE.test(body.code)) {
    return json({ error: 'Invalid handoff code' }, 400)
  }

  const db = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  if (body.op === 'put') {
    const payload = cleanPayload(body.payload)
    if (!payload) return json({ error: 'Invalid Telegram payload' }, 400)
    const { error } = await db
      .from('telegram_handoffs')
      .upsert({ code: body.code, payload, created_at: new Date().toISOString() }, { onConflict: 'code' })
    if (error) return json({ error: error.message }, 500)
    return json({ ok: true })
  }

  if (body.op === 'take') {
    const { data, error } = await db
      .from('telegram_handoffs')
      .select('payload,created_at')
      .eq('code', body.code)
      .maybeSingle()
    if (error) return json({ error: error.message }, 500)
    if (!data) return json({ error: 'No handoff yet' }, 404)
    const age = (Date.now() - Date.parse(String(data.created_at))) / 1000
    await db.from('telegram_handoffs').delete().eq('code', body.code)
    if (!Number.isFinite(age) || age > MAX_AGE_SECONDS) return json({ error: 'Handoff expired' }, 410)
    return json({ payload: data.payload })
  }

  return json({ error: 'Unknown operation' }, 400)
})
