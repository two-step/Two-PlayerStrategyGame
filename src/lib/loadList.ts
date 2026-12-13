// Abbreviated load notation — the same one the Telegram bot prints under its
// localized "Загрузки:" caption (bot/art.ts:buildListLines): figure ids in
// placement order, comma-separated, without leading zeros (`6`, not `06`).

/**
 * Formats loaded figure ids for display under a container.
 * Preconditions: `ids` are figure ids in placement order.
 * Postconditions: one comma-separated string, no leading zeros, no trailing comma.
 * Invariants: input order is preserved; an empty list yields an empty string.
 */
export function formatLoadList(ids: readonly (number | string)[]): string {
  return ids.map((id) => String(id)).join(', ')
}
