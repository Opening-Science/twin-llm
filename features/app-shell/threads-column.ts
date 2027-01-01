/**
 * Whether the threads stand in a column beside the ask page on a wide screen.
 * They do until someone hides them. Pure.
 */

/** The cookie the layout reads; its name stays, so a choice already made still holds. */
export const THREADS_COOKIE = "twinllm-sidebar";

const ONE_YEAR_S = 60 * 60 * 24 * 365;

/** Only the exact value `tucked` hides the column. */
export const threadsShownFromCookie = (value: string | undefined): boolean =>
  value !== "tucked";

/** The cookie as `document.cookie` takes it. */
export const threadsCookie = (shown: boolean): string =>
  `${THREADS_COOKIE}=${shown ? "pinned" : "tucked"}; Path=/; Max-Age=${ONE_YEAR_S}; SameSite=Lax`;
