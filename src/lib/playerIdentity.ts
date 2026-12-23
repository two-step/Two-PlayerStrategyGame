import type { PuzzleStowProfile } from './supabaseClient'

/** Identity rendered in a game score panel: a display name and an optional image URL. */
export interface ScorePanelIdentity {
  /** Text placed below the avatar (the player's nickname or the bot's name). */
  name: string
  /** Image source for the avatar, or null to render the shared silhouette. */
  avatarUrl: string | null
  /** Lodar qualification tier name (e.g. UnderLodar), shown as a badge when known. */
  qualification?: string | null
  /** Decisive PvP wins/losses, shown as Won/Lost counters when known. */
  wins?: number
  losses?: number
}

type ProfileIdentityFields = Pick<PuzzleStowProfile, 'name' | 'nickname' | 'use_nickname' | 'avatar' | 'avatar_content_type'>

/**
 * Converts public.users.avatar (Postgres bytea hex) into an inline image URL.
 * Preconditions: `hex` is null or a hex-escape string (`\x...`) / bare hex.
 * Postconditions: returns a `data:` URL for valid bytes, null for absent/malformed input.
 * Invariants: never throws; `contentType` defaults to image/jpeg when not supplied.
 */
export function byteaHexToDataUrl(hex: string | null | undefined, contentType?: string | null): string | null {
  if (!hex) return null
  const clean = hex.startsWith('\\x') ? hex.slice(2) : hex
  if (!clean || clean.length % 2 !== 0 || /[^0-9a-fA-F]/.test(clean)) return null
  let binary = ''
  for (let i = 0; i < clean.length; i += 2) {
    binary += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16))
  }
  return `data:${contentType || 'image/jpeg'};base64,${btoa(binary)}`
}

/**
 * Resolves the name shown under a player's avatar, matching ProfilePage's
 * `shownAs = useNickname ? nickname : displayName` rule.
 * Preconditions: `profile` may be null while signed out or still loading.
 * Postconditions: returns the nickname only when `use_nickname` is set, otherwise the
 * display name, otherwise `fallback`.
 * Invariants: never returns an empty string when `fallback` is non-empty.
 */
export function profileDisplayName(profile: ProfileIdentityFields | null | undefined, fallback: string): string {
  if (!profile) return fallback
  const name = profile.name?.trim()
  if (!profile.use_nickname) return name || fallback
  return profile.nickname?.trim() || name || fallback
}

/**
 * Builds the score-panel identity for the signed-in player.
 * Preconditions: `profile` may be null; `fallback` is the translated guest label.
 * Postconditions: name follows `profileDisplayName`; avatar follows `byteaHexToDataUrl`.
 * Invariants: pure — does not mutate the profile and never throws.
 */
export function buildPlayerIdentity(profile: ProfileIdentityFields | null | undefined, fallback: string): ScorePanelIdentity {
  return {
    name: profileDisplayName(profile, fallback),
    avatarUrl: byteaHexToDataUrl(profile?.avatar, profile?.avatar_content_type),
  }
}
