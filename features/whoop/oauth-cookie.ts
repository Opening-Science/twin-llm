/** Shared cookie name for the Whoop OAuth CSRF state (the state value is exactly 8 chars). */
export const WHOOP_OAUTH_STATE_COOKIE = "whoop_oauth_state";

/**
 * Set when the link is for a scan subject who is not Self (`?subject=` on
 * authorize), so the callback stores that person's tokens apart from the
 * owner's. Cleared on every authorize without one and on every callback.
 */
export const WHOOP_OAUTH_SUBJECT_COOKIE = "whoop_oauth_subject";

/** A subject id as the database makes them (cuid); anything else is ignored. */
export const parseWhoopSubjectId = (value: string | null | undefined): string | null =>
  value && /^[a-z0-9][a-z0-9-]{7,39}$/i.test(value) ? value : null;
