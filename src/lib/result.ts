// Result<T, E> for new code in the TO_DO 53 refactor (AGENTS.md §4: errors via
// Result, not throw). Precondition: none. Postcondition: every failure carries a
// typed error value; no function in this module throws. Invariant: `ok` is the
// single discriminator, so `value` and `error` are never both meaningful.
// The engine keeps its established `{ ok, reason }` shape — this type is for
// new application-layer helpers only, never a change to rules.ts canon.

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E }

/** Wrap a successful value. */
export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value }
}

/** Wrap a failure. */
export function err<E>(error: E): Result<never, E> {
  return { ok: false, error }
}

/** Type guard for the success branch. */
export function isOk<T, E>(result: Result<T, E>): result is { ok: true; value: T } {
  return result.ok
}
