import { createHash, timingSafeEqual } from "node:crypto";

/**
 * The Mac app's launch key (docs/mac-app.md): when the app starts this server
 * it sets `TWINLLM_LAUNCH_TOKEN`, and puts the same value in its own web
 * view's cookie store as `twinllm_launch` before the first page loads. With
 * the key set, every page and API route answers only a request carrying that
 * cookie, so another program on this Mac, or a browser tab, cannot use the
 * server the app started. Without the key nothing changes.
 *
 * The server never sets the cookie, and the key never goes in a URL. A key
 * shorter than `MIN_LAUNCH_TOKEN_LENGTH` is a mistake, not a mode: every
 * request is refused until it is fixed. Pure but for hashing, so it is tested
 * with plain requests.
 */

export const LAUNCH_COOKIE = "twinllm_launch";
export const MIN_LAUNCH_TOKEN_LENGTH = 32;

export type LaunchToken =
  | Readonly<{ kind: "off" }>
  | Readonly<{ kind: "on"; token: string }>
  | Readonly<{ kind: "too-short" }>;

export type LaunchRefusal = "missing" | "wrong" | "too-short";

/** The key as set (`TWINLLM_LAUNCH_TOKEN`): off when unset or empty. */
export const readLaunchToken = (token: string | undefined): LaunchToken => {
  if (token === undefined || token === "") return { kind: "off" };
  return token.length < MIN_LAUNCH_TOKEN_LENGTH
    ? { kind: "too-short" }
    : { kind: "on", token };
};

/** The first value of one cookie in a `Cookie` header, or null. */
export const cookieValue = (header: string | null, name: string): string | null => {
  for (const part of (header ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
};

const digest = (value: string): Buffer => createHash("sha256").update(value).digest();

/** Compared as SHA-256 digests, so neither the key's length nor its text leaks in time. */
const sameKey = (given: string, token: string): boolean =>
  timingSafeEqual(digest(given), digest(token));

/** Why a request carrying this cookie value (null: none) may not go on, or null when it may. */
export const checkLaunchCookie = (
  given: string | null,
  launch: LaunchToken,
): LaunchRefusal | null => {
  if (launch.kind === "off") return null;
  if (launch.kind === "too-short") return "too-short";
  if (given === null) return "missing";
  return sameKey(given, launch.token) ? null : "wrong";
};

/** Why the request may not go on, or null when it may. */
export const checkLaunchToken = (
  request: Request,
  launch: LaunchToken,
): LaunchRefusal | null =>
  checkLaunchCookie(cookieValue(request.headers.get("cookie"), LAUNCH_COOKIE), launch);

/** A refusal: 403, no body, so nothing about the app is shown. */
export const launchRefusalResponse = (): Response =>
  new Response(null, { status: 403, headers: { "cache-control": "no-store" } });
