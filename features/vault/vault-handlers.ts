import { z } from "zod";

import {
  hostnameOfHostHeader,
  isLoopbackHostname,
} from "@/infrastructure/auth-off-request-guard";
import { tokenToCheck, unlockTokens, VAULT_COOKIE } from "@/infrastructure/vault-gate";
import { MAX_PASSPHRASE_LENGTH } from "@/infrastructure/vault-passphrase-policy";
import { type VaultSessions } from "@/infrastructure/vault-session";

import { VAULT_COPY } from "./vault-copy";
import {
  lockVault,
  recoverVault,
  setUpVault,
  unlockVault,
  type Refused,
  type VaultServiceDeps,
} from "./vault-service";

/**
 * The vault's routes (#142): status, setup, unlock, recover and lock. They
 * answer in personal mode only. A successful setup, unlock or recovery sets
 * the unlock cookie (HttpOnly, SameSite=Strict, Path=/, Secure over https,
 * see `unlockCookieSecure`);
 * lock clears it. Bodies are parsed and dropped; a passphrase or code never
 * reaches a log or a response.
 */

export type VaultStatus = "synthetic" | "not-set-up" | "locked" | "unlocked";

export type VaultHandlerDeps = Readonly<{
  dataMode: () => "synthetic" | "personal";
  actorId: () => Promise<string | null>;
  service: () => VaultServiceDeps;
  sessions: () => VaultSessions;
  idleMs: () => number;
  setupState: (actorId: string) => Promise<"set-up" | "not-set-up" | "unreadable">;
  onIdleLock: (actorId: string) => Promise<void>;
  logError: (message: string, name: string) => void;
  /** True when auth is on (Clerk), false for a local install with auth off. */
  signedIn: () => boolean;
}>;

const NO_STORE = { "cache-control": "no-store" } as const;

export const vaultJson = (
  body: unknown,
  status = 200,
  headers: HeadersInit = {},
): Response => Response.json(body, { status, headers: { ...NO_STORE, ...headers } });

export const refusedResponse = (result: Refused): Response =>
  vaultJson(
    {
      error: result.message,
      ...(result.code === undefined ? {} : { code: result.code }),
    },
    result.status,
    result.retryAfterSeconds === undefined
      ? {}
      : { "retry-after": String(result.retryAfterSeconds) },
  );

/** The unlock cookie: a session cookie the page's scripts cannot read. */
export const unlockCookie = (token: string, secure: boolean): string =>
  [
    // The Mac companion's activity feed relies on this name, Path and SameSite (docs/activity.md).
    `${VAULT_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    ...(secure ? ["Secure"] : []),
  ].join("; ");

export const clearedUnlockCookie = (secure: boolean): string =>
  [
    `${VAULT_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Max-Age=0",
    ...(secure ? ["Secure"] : []),
  ].join("; ");

/**
 * Whether the unlock cookie is sent with `Secure`: over https, when a reverse
 * proxy that ends TLS says so in `X-Forwarded-Proto`, and always on a
 * signed-in server reached by any name but this machine's, where the browser
 * reaches it over https even when no proxy header says so. The header can only
 * add `Secure`, never take it away, so a client that sends it cannot weaken
 * the cookie. A local install on plain http://localhost keeps a cookie
 * every browser stores.
 */
export const unlockCookieSecure = (request: Request, signedIn: boolean): boolean => {
  if (new URL(request.url).protocol === "https:") return true;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (proto?.toLowerCase() === "https") return true;
  if (!signedIn) return false;
  const host = request.headers.get("host");
  const hostname = host === null ? null : hostnameOfHostHeader(host);
  return hostname === null || !isLoopbackHostname(hostname);
};

const passphrase = z
  .string()
  .min(1)
  .max(MAX_PASSPHRASE_LENGTH * 4);
const setupBody = z.object({ passphrase });
const unlockBody = z.object({ passphrase });
const recoverBody = z.object({ code: z.string().min(1).max(200), passphrase });

export const readVaultJson = async <T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<T | null> => {
  const raw: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

export type Personal =
  Readonly<{ ok: true; actorId: string }> | Readonly<{ ok: false; response: Response }>;

export const personalActor = async (deps: VaultHandlerDeps): Promise<Personal> => {
  if (deps.dataMode() !== "personal") {
    return { ok: false, response: vaultJson({ error: VAULT_COPY.syntheticMode }, 404) };
  }
  const actorId = await deps.actorId();
  return actorId === null
    ? { ok: false, response: vaultJson({ error: "Sign in to continue." }, 401) }
    : { ok: true, actorId };
};

export const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : typeof error;

export const createVaultHandlers = (deps: VaultHandlerDeps) => {
  const secure = (request: Request): boolean =>
    unlockCookieSecure(request, deps.signedIn());

  const guarded =
    (label: string, run: (request: Request) => Promise<Response>) =>
    async (request: Request): Promise<Response> => {
      try {
        return await run(request);
      } catch (error) {
        deps.logError(`[vault] ${label} failed`, errorName(error));
        return vaultJson({ error: VAULT_COPY.failed }, 500);
      }
    };

  const status = guarded("status", async (request) => {
    if (deps.dataMode() !== "personal") return vaultJson({ status: "synthetic" });
    const actorId = await deps.actorId();
    if (actorId === null) return vaultJson({ error: "Sign in to continue." }, 401);
    const sessions = deps.sessions();
    const tokens = unlockTokens(request.headers.get("cookie"));
    const token = tokenToCheck(sessions, actorId, tokens, deps.idleMs());
    const check = sessions.check(actorId, token, deps.idleMs());
    if (check.kind === "unlocked") return vaultJson({ status: "unlocked" });
    if (check.kind === "idle-locked") await deps.onIdleLock(actorId);
    const setup = await deps.setupState(actorId);
    return vaultJson({ status: setup === "not-set-up" ? "not-set-up" : "locked" });
  });

  const opened = (
    request: Request,
    token: string,
    body: Readonly<Record<string, unknown>>,
  ): Response =>
    vaultJson(body, 200, { "set-cookie": unlockCookie(token, secure(request)) });

  const setup = guarded("setup", async (request) => {
    const who = await personalActor(deps);
    if (!who.ok) return who.response;
    const body = await readVaultJson(request, setupBody);
    if (body === null) return vaultJson({ error: VAULT_COPY.badRequest }, 400);
    const result = await setUpVault(deps.service(), who.actorId, body.passphrase);
    return result.kind === "refused"
      ? refusedResponse(result)
      : opened(request, result.token, { recoveryCode: result.recoveryCode });
  });

  const unlock = guarded("unlock", async (request) => {
    const who = await personalActor(deps);
    if (!who.ok) return who.response;
    const body = await readVaultJson(request, unlockBody);
    if (body === null) return vaultJson({ error: VAULT_COPY.badRequest }, 400);
    const result = await unlockVault(deps.service(), who.actorId, body.passphrase);
    return result.kind === "refused"
      ? refusedResponse(result)
      : opened(request, result.token, { status: "unlocked" });
  });

  const recover = guarded("recover", async (request) => {
    const who = await personalActor(deps);
    if (!who.ok) return who.response;
    const body = await readVaultJson(request, recoverBody);
    if (body === null) return vaultJson({ error: VAULT_COPY.badRequest }, 400);
    const result = await recoverVault(
      deps.service(),
      who.actorId,
      body.code,
      body.passphrase,
    );
    return result.kind === "refused"
      ? refusedResponse(result)
      : opened(request, result.token, { recoveryCode: result.recoveryCode });
  });

  /**
   * Locks the caller's vault. Only the browser holding the unlock cookie can
   * lock, so another user of this machine cannot lock it for them; without a
   * valid cookie there is nothing open for this caller and the answer is the
   * same.
   */
  const lock = guarded("lock", async (request) => {
    const who = await personalActor(deps);
    if (!who.ok) return who.response;
    // Any copy that matches ends the session, so every copy is useless after.
    const sessions = deps.sessions();
    const tokens = unlockTokens(request.headers.get("cookie"));
    const token = tokenToCheck(sessions, who.actorId, tokens, deps.idleMs());
    const check = sessions.check(who.actorId, token, deps.idleMs());
    if (check.kind === "unlocked") await lockVault(deps.service(), who.actorId);
    if (check.kind === "idle-locked") await deps.onIdleLock(who.actorId);
    return vaultJson({ status: "locked" }, 200, {
      "set-cookie": clearedUnlockCookie(secure(request)),
    });
  });

  return { status, setup, unlock, recover, lock };
};
