// Feedback entry point (TO_DO.docx 119, first slice): opens the visitor's own
// email client with a pre-filled letter to support@puzzlestow.com. No web form
// and no topic picker yet — that follows in a later task.
//
// Preconditions: none (pure module).
// Postconditions: feedbackMailto() returns a URL any browser hands to the OS
// mail client.
// Invariants: the recipient is a public mailbox, never a secret; nothing is
// sent from this module — the visitor's client owns the actual message.

/** Public support mailbox; overridable at build time via VITE_SUPPORT_EMAIL. */
const configuredEmail = import.meta.env.VITE_SUPPORT_EMAIL

/**
 * Address feedback letters are sent to.
 * Precondition: VITE_SUPPORT_EMAIL, when set, is a non-empty string.
 * Postcondition: trimmed address, defaulting to the public PuzzleStow mailbox.
 */
export const SUPPORT_EMAIL: string =
  typeof configuredEmail === "string" && configuredEmail.trim().length > 0
    ? configuredEmail.trim()
    : "support@puzzlestow.com"

/**
 * Builds a mailto: URL with a pre-filled subject.
 * Precondition: subject is a plain string (spaces and unicode allowed).
 * Postcondition: percent-encoded subject after the recipient.
 */
export function feedbackMailto(subject: string): string {
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`
}
