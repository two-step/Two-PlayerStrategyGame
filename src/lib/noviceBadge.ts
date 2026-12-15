

// "Новичок" badge — the tutorial-completion mark that unlocks Practice. Sergey,
// 2026-12-02: Practice is for players who have already learned how to move in the
// Sandbox tutorial. There is no users column for the badge yet, so it is kept per
// account in localStorage; switch to a profile field when the badge goes server-side.
const NOVICE_BADGE_KEY = 'ps_novice_badge'

function noviceBadgeKey(userId?: string | null): string {
  return userId ? `${NOVICE_BADGE_KEY}:${userId}` : NOVICE_BADGE_KEY
}

/** Shared hasNoviceBadge used by the extracted pages. */
export function hasNoviceBadge(userId?: string | null): boolean {
  try { return window.localStorage.getItem(noviceBadgeKey(userId)) === '1' } catch { return false }
}

/** Shared awardNoviceBadge used by the extracted pages. */
export function awardNoviceBadge(userId?: string | null): void {
  try { window.localStorage.setItem(noviceBadgeKey(userId), '1') } catch { /* storage disabled */ }
}
