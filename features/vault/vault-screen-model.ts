import { MIN_PASSPHRASE_LENGTH } from "@/infrastructure/vault-passphrase-policy";

import { VAULT_COPY } from "./vault-copy";

/**
 * The unlock screen's steps and checks, without React (#142). The server
 * checks the passphrase again; these only save a round trip.
 */

export type VaultStep = "setup" | "unlock" | "recover" | "code" | "fingerprint";

/** The steps with a passphrase form. */
export type FormStep = Exclude<VaultStep, "code" | "fingerprint">;

/** Which route a step's form posts to. */
export const VAULT_ROUTE: Readonly<Record<FormStep, string>> = {
  setup: "/api/vault/setup",
  unlock: "/api/vault/unlock",
  recover: "/api/vault/recover",
};

/**
 * After the recovery code is saved: the fingerprint page where this browser
 * and this address can do it, else nothing more. Null while the browser has
 * not answered yet counts as no.
 */
export const stepAfterCode = (supported: boolean | null): "fingerprint" | null =>
  supported === true ? "fingerprint" : null;

/** The step to show first for a refusal code from the gate. */
export const firstStep = (code: string): VaultStep =>
  code === "PERSONAL_DATA_NOT_SET_UP" ? "setup" : "unlock";

/** The first sentence of the lock page names the fingerprint only while its button is shown. */
export const unlockLead = (fingerprint: boolean): string =>
  fingerprint ? VAULT_COPY.unlockLeadFingerprint : VAULT_COPY.unlockLead;

/** A plain sentence when a new passphrase and its repeat cannot be sent, else null. */
export const newPassphraseProblem = (
  passphrase: string,
  repeat: string,
): string | null => {
  if ([...passphrase.normalize("NFC")].length < MIN_PASSPHRASE_LENGTH) {
    return `Use at least ${MIN_PASSPHRASE_LENGTH} characters.`;
  }
  return passphrase === repeat ? null : VAULT_COPY.mismatch;
};

/** After a 200: the new recovery code to show once, or null to reload the page. */
export const recoveryCodeIn = (body: unknown): string | null => {
  const code =
    typeof body === "object" && body !== null ? Reflect.get(body, "recoveryCode") : null;
  return typeof code === "string" && code.length > 0 ? code : null;
};

/** The sentence to show for a refusal, from the route's `{ error }`, or a fallback. */
export const errorFrom = (body: unknown): string => {
  const error =
    typeof body === "object" && body !== null ? Reflect.get(body, "error") : null;
  return typeof error === "string" && error.length > 0 ? error : VAULT_COPY.failed;
};

/**
 * The address to load the page afresh: the current one without its fragment.
 * Replacing the address with itself while it ends in `#main` (the skip link
 * adds it) only scrolls and does not load the page, so an unlock would look
 * stuck and a lock would leave the data on screen.
 */
export const freshAddress = (href: string): string => {
  const index = href.indexOf("#");
  return index === -1 ? href : href.slice(0, index);
};

/**
 * Whether the browser says another site led to this page request
 * (`Sec-Fetch-Site`, which a page cannot set). Only `cross-site`: a
 * same-site request carries the unlock cookie. A browser that does not send
 * the header is left to the mark alone.
 */
export const arrivedFromAnotherSite = (secFetchSite: string | null): boolean =>
  secFetchSite === "cross-site";

/**
 * The lock screen reloads by itself at most once per arrival. It reloads when
 * the server says this browser is unlocked although the page came back
 * locked, which is right after an OAuth return: the unlock cookie is
 * SameSite=Strict, so the page reached from another site did not get it and
 * the reload does. If the reloaded page is still locked for any reason, the
 * mark stops a second reload and the unlock form stays.
 *
 * The mark lives in sessionStorage so it survives the reload: the page's
 * address and the time. It counts only for the same address and for a short
 * while, and a successful unlock clears it. Without storage there is no
 * automatic reload at all.
 *
 * A page request from another site clears it too: that is a new arrival, not
 * the reload, however soon it comes. The browser marks the screen's own
 * reload as same-origin, unless the server sends that reload through another
 * site first (a sign-in check), which then counts as one more arrival.
 */
export const RELOAD_MARK = "twinllm-vault-reload";
export const RELOAD_MARK_MS = 30_000;

/** The part of `sessionStorage` the mark needs; any call may throw. */
export type MarkStore = Readonly<{
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}>;

const markOf = (raw: string | null): Readonly<{ href: string; at: number }> | null => {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const href = Reflect.get(parsed, "href");
    const at = Reflect.get(parsed, "at");
    return typeof href === "string" && typeof at === "number" ? { href, at } : null;
  } catch {
    return null;
  }
};

/**
 * Whether the lock screen may reload now; when it may, the mark is written
 * first, so the reloaded page will not reload again. False when the store is
 * missing or throws.
 */
export const mayReloadOnce = (
  store: MarkStore | null,
  href: string,
  now: number,
): boolean => {
  if (store === null) return false;
  try {
    const mark = markOf(store.getItem(RELOAD_MARK));
    if (
      mark !== null &&
      mark.href === href &&
      now - mark.at >= 0 &&
      now - mark.at < RELOAD_MARK_MS
    ) {
      return false;
    }
    const value = JSON.stringify({ href, at: now });
    store.setItem(RELOAD_MARK, value);
    return store.getItem(RELOAD_MARK) === value;
  } catch {
    return false;
  }
};

/** After a successful unlock, setup or recovery, or on a new arrival: one reload is allowed again. */
export const clearReloadMark = (store: MarkStore | null): void => {
  try {
    store?.removeItem(RELOAD_MARK);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
};

/** What the lock screen's on-load check needs, so a test can run it with fakes. */
export type ArrivalDeps = Readonly<{
  status: () => Promise<unknown>;
  store: MarkStore | null;
  /** From `arrivedFromAnotherSite`, for the request that drew this page. */
  fromAnotherSite: boolean;
  href: string;
  now: number;
  /** False once this screen has gone: a late answer must not reload another page. */
  stillShown: () => boolean;
  reload: (address: string) => void;
}>;

/**
 * The lock screen's on-load check: asks the status route and reloads, once
 * at most, when it says this browser is unlocked. True when it reloaded.
 * A failed request or an odd answer leaves the form.
 */
export const reloadIfUnlocked = async (deps: ArrivalDeps): Promise<boolean> => {
  let body: unknown;
  try {
    body = await deps.status();
  } catch {
    return false;
  }
  const unlocked =
    typeof body === "object" &&
    body !== null &&
    Reflect.get(body, "status") === "unlocked";
  if (!deps.stillShown()) return false;
  const address = freshAddress(deps.href);
  if (deps.fromAnotherSite) clearReloadMark(deps.store);
  if (!unlocked || !mayReloadOnce(deps.store, address, deps.now)) return false;
  deps.reload(address);
  return true;
};
