import { supabase } from './supabaseClient'

// "Новичок" badge — the tutorial-completion mark that unlocks Practice and
// Rated Play. Sergey, 2026-12-02: Practice is for players who have already
// learned how to move in the Sandbox tutorial. Since TO_DO 54 the badge is
// recorded in public.users.novice_badge; localStorage stays as a same-browser
// fallback so a failed write or an account created before the column existed
// keeps working and can be synced when the profile loads.
const NOVICE_BADGE_KEY = 'ps_novice_badge'

function noviceBadgeKey(userId?: string | null): string {
  return userId ? `${NOVICE_BADGE_KEY}:${userId}` : NOVICE_BADGE_KEY
}

function storeLocalNoviceBadge(userId?: string | null): void {
  try { window.localStorage.setItem(noviceBadgeKey(userId), '1') } catch { /* storage disabled */ }
}

/**
 * Read the browser-local fallback for the Novice badge.
 * Precondition: none; localStorage may be unavailable.
 * Postcondition: true when this browser remembers the badge for the account.
 * Invariant: never throws when localStorage is disabled.
 */
export function hasNoviceBadge(userId?: string | null): boolean {
  try { return window.localStorage.getItem(noviceBadgeKey(userId)) === '1' } catch { return false }
}

/**
 * Award the Novice badge after the Sandbox tutorial: write novice_badge = true
 * to the user's public.users row and keep the browser-local fallback.
 * Precondition: userId is the signed-in account id (null when logged out).
 * Postcondition: localStorage is marked; true means the profile row was saved.
 * Invariant: a missing userId or Supabase failure never throws and preserves
 * the local fallback for a later profile-load sync.
 */
export async function awardNoviceBadge(userId?: string | null): Promise<boolean> {
  storeLocalNoviceBadge(userId)
  if (!userId) return false
  try {
    const { error } = await supabase.from('users').update({ novice_badge: true }).eq('id', userId)
    return error === null
  } catch {
    return false
  }
}
