// Supabase Edge Function: exchange a signed Telegram Login Widget payload for
// a real Supabase Auth session. Supabase Auth has no `telegram` OAuth provider,
// so the widget's HMAC must be verified server-side with the bot token before
// any account is created or any Supabase token is returned.
//
// Environment: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
// BOT_TOKEN (the same secret the Telegram bot uses; TELEGRAM_BOT_TOKEN is kept
// as a legacy fallback). `verify_jwt = false` in config.toml is intentional:
// the caller is not signed in yet and authenticates with Telegram's HMAC.

import { createClient } from 'jsr:@supabase/supabase-js@2'
import {
  resolveTelegramLink,
  safeTelegramName,
  telegramCheckString,
  telegramUserEmail,
  validateTelegramPayload,
  type TelegramLoginPayload,
} from './logic.ts'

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

function toHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function equalHash(left: string, right: string): boolean {
  if (left.length !== right.length) return false
  let difference = 0
  for (let i = 0; i < left.length; i += 1) difference |= left.charCodeAt(i) ^ right.charCodeAt(i)
  return difference === 0
}

async function verifyTelegram(payload: TelegramLoginPayload, token: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(token),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(telegramCheckString({ ...payload, hash: undefined })),
  )
  return equalHash(toHex(signature), payload.hash)
}

async function findOrCreateUser(
  db: ReturnType<typeof createClient>,
  payload: TelegramLoginPayload,
): Promise<{ id: string; email: string }> {
  const email = telegramUserEmail(payload.id)
  const { data: linked } = await db
    .from('users')
    .select('id')
    .eq('telegram_id', payload.id)
    .maybeSingle()
  if (linked?.id) return { id: linked.id as string, email }

  const name = safeTelegramName(payload)
  const metadata = {
    name,
    telegram_id: payload.id,
    provider: 'telegram',
    agreed_to_terms_at: new Date().toISOString(),
  }
  const { data: created, error: createError } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: metadata,
  })
  if (created.user) {
    await db.from('users').update({ telegram_id: payload.id }).eq('id', created.user.id)
    return { id: created.user.id, email }
  }

  // A previous attempt may have created the Auth user without linking the
  // profile (e.g. function failed after createUser). Recover by email.
  if (!createError?.message.includes('already registered')) throw new Error(createError?.message ?? 'createUser failed')
  let page = 1
  while (page <= 20) {
    const { data: listed } = await db.auth.admin.listUsers({ page, perPage: 200 })
    const match = listed?.users?.find((user) => user.email === email)
    if (match) {
      await db.auth.admin.updateUserById(match.id, { user_metadata: metadata })
      await db.from('users').update({ telegram_id: payload.id }).eq('id', match.id)
      return { id: match.id, email }
    }
    if (!listed?.users?.length) break
    page += 1
  }
  throw new Error('Telegram account could not be linked')
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const botToken = Deno.env.get('BOT_TOKEN') ?? Deno.env.get('TELEGRAM_BOT_TOKEN')
    if (!url || !anonKey || !serviceKey || !botToken) return json({ error: 'Function is not configured' }, 500)

    const body = await req.json().catch(() => null) as Record<string, unknown> | null
    const checked = validateTelegramPayload(body)
    if (!checked.ok || !checked.value) return json({ error: checked.error ?? 'Invalid payload' }, 400)
    const payload = checked.value
    if (!await verifyTelegram(payload, botToken)) return json({ error: 'Telegram signature mismatch' }, 401)

    const db = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // A signed-in caller (the profile page's "Link Telegram") wants the Telegram
    // account attached to the account they already use, not a second one created.
    // supabase-js sends their JWT on invoke(); an anonymous visitor sends only the
    // publishable key, which getUser() rejects — that is the sign-in path.
    const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
    let currentUserId: string | null = null
    if (bearer) {
      const { data: who } = await db.auth.getUser(bearer)
      currentUserId = who?.user?.id ?? null
    }

    if (currentUserId) {
      const { data: owner } = await db
        .from('users')
        .select('id')
        .eq('telegram_id', payload.id)
        .maybeSingle()
      const decision = resolveTelegramLink(currentUserId, (owner?.id as string | undefined) ?? null)
      if (decision === 'conflict') {
        return json({ error: 'This Telegram account is already linked to another PuzzleStow account' }, 409)
      }
      if (decision === 'link') {
        const { error: linkError } = await db
          .from('users')
          .update({ telegram_id: payload.id })
          .eq('id', currentUserId)
        if (linkError) return json({ error: linkError.message }, 500)
        // Mirror the link into auth metadata without dropping the keys the trigger
        // and the profile form already rely on.
        const { data: existing } = await db.auth.admin.getUserById(currentUserId)
        await db.auth.admin.updateUserById(currentUserId, {
          user_metadata: {
            ...(existing?.user?.user_metadata ?? {}),
            telegram_id: payload.id,
            telegram_username: payload.username ?? null,
          },
        })
      }
      return json({ linked: true, user_id: currentUserId, telegram_id: payload.id })
    }

    const account = await findOrCreateUser(db, payload)

    const { data: link, error: linkError } = await db.auth.admin.generateLink({
      type: 'magiclink',
      email: account.email,
      options: { redirectTo: 'https://puzzlestow.com/auth/telegram' },
    })
    if (linkError || !link?.properties?.hashed_token) {
      return json({ error: linkError?.message ?? 'Could not issue a login token' }, 500)
    }

    // Exchange the hashed token for a session. GoTrue has no
    // `grant_type=magiclink` (it answers 400 unsupported_grant_type) — the
    // documented way to redeem a token_hash is POST /auth/v1/verify.
    const tokenResponse = await fetch(`${url}/auth/v1/verify`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'magiclink', token_hash: link.properties.hashed_token }),
    })
    const session = await tokenResponse.json().catch(() => null) as Record<string, unknown> | null
    if (!tokenResponse.ok || !session?.access_token || !session?.refresh_token) {
      return json({ error: 'Could not create a Supabase session' }, 502)
    }
    return json({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_in: session.expires_in,
      token_type: session.token_type,
      user_id: account.id,
    })
  } catch (error) {
    return json({ error: message(error) }, 500)
  }
})
