import { describe, expect, test } from "bun:test";

import {
  checkVault,
  createWithUnlocked,
  LOCKED_MESSAGE,
  NOT_SET_UP_MESSAGE,
  unlockTokens,
  type VaultGateDeps,
  type VaultSetupState,
} from "./vault-gate";
import { createVaultSessions } from "./vault-session";

const IDLE = 15 * 60_000;

const setup = (
  overrides: Partial<{
    mode: "synthetic" | "personal";
    actor: string | null;
    state: VaultSetupState;
  }> = {},
) => {
  let at = 0;
  const sessions = createVaultSessions(() => at);
  const idleLocked: string[] = [];
  const deps: VaultGateDeps = {
    dataMode: () => overrides.mode ?? "personal",
    actorId: async () => (overrides.actor === undefined ? "actor-a" : overrides.actor),
    sessions: () => sessions,
    idleMs: () => IDLE,
    setupState: async () => overrides.state ?? "set-up",
    onIdleLock: async (actorId) => {
      idleLocked.push(actorId);
    },
  };
  return {
    deps,
    sessions,
    idleLocked,
    advance: (ms: number) => {
      at += ms;
    },
  };
};

describe("the unlock gate (#142)", () => {
  test("synthetic mode always passes, with no keys", async () => {
    const { deps } = setup({ mode: "synthetic" });
    expect(await checkVault(deps, null)).toEqual({ ok: true, actorId: null, keys: null });
  });

  test("personal mode without a session: 423, set up or unlock", async () => {
    expect(await checkVault(setup().deps, null)).toEqual({
      ok: false,
      status: 423,
      code: "PERSONAL_DATA_LOCKED",
      message: LOCKED_MESSAGE,
    });
    expect(await checkVault(setup({ state: "not-set-up" }).deps, null)).toEqual({
      ok: false,
      status: 423,
      code: "PERSONAL_DATA_NOT_SET_UP",
      message: NOT_SET_UP_MESSAGE,
    });
    expect(await checkVault(setup({ state: "unreadable" }).deps, null)).toMatchObject({
      status: 423,
      code: "PERSONAL_DATA_LOCKED",
    });
  });

  test("no actor is a sign-in refusal", async () => {
    expect(await checkVault(setup({ actor: null }).deps, null)).toEqual({
      ok: false,
      status: 401,
      code: "SIGN_IN",
      message: "Sign in to continue.",
    });
  });

  test("the right cookie passes with the keys; the wrong one does not", async () => {
    const { deps, sessions } = setup();
    sessions.open("actor-a", "0123456789abcdef", Buffer.alloc(32, 1), "right");
    const passed = await checkVault(deps, "right");
    expect(passed.ok && passed.keys?.keyId).toBe("0123456789abcdef");
    expect((await checkVault(deps, "wrong")).ok).toBe(false);
  });

  test("an idle session is locked and recorded once", async () => {
    const { deps, sessions, idleLocked, advance } = setup();
    sessions.open("actor-a", "0123456789abcdef", Buffer.alloc(32, 1), "right");
    advance(IDLE);
    expect(await checkVault(deps, "right")).toMatchObject({ status: 423 });
    expect(await checkVault(deps, "right")).toMatchObject({ status: 423 });
    expect(idleLocked).toEqual(["actor-a"]);
  });

  test("a wrapped handler runs only when unlocked, with its own arguments", async () => {
    const { deps, sessions } = setup();
    const seen: unknown[] = [];
    const handler = createWithUnlocked(() => deps)(async (
      request: Request,
      context: { id: string },
    ) => {
      seen.push([request.method, context.id]);
      return new Response("ok");
    });
    const locked = await handler(new Request("http://localhost/x"), { id: "1" });
    expect([locked.status, await locked.json()]).toEqual([
      423,
      { error: LOCKED_MESSAGE, code: "PERSONAL_DATA_LOCKED" },
    ]);
    expect(locked.headers.get("cache-control")).toBe("no-store");
    sessions.open("actor-a", "0123456789abcdef", Buffer.alloc(32, 1), "right");
    const open = await handler(
      new Request("http://localhost/x", {
        method: "POST",
        headers: { cookie: "theme=dark; twinllm_unlock=right" },
      }),
      { id: "2" },
    );
    expect([open.status, await open.text()]).toEqual([200, "ok"]);
    expect(seen).toEqual([["POST", "2"]]);
  });
});

describe("one reading of the unlock cookie for every reader", () => {
  const GOOD = "right";
  const KEY = Buffer.alloc(32, 1);
  const request = (cookie: string) =>
    new Request("http://localhost/x", { headers: { cookie } });

  test("the copies in header order, each value once, empty ones left out", () => {
    expect(unlockTokens(`a=1; twinllm_unlock=${GOOD}; b=2`)).toEqual([GOOD]);
    expect(unlockTokens(`twinllm_unlock=${GOOD}; twinllm_unlock=${GOOD}`)).toEqual([
      GOOD,
    ]);
    expect(unlockTokens(`twinllm_unlock=stale; twinllm_unlock=${GOOD}`)).toEqual([
      "stale",
      GOOD,
    ]);
    expect(unlockTokens("x_twinllm_unlock=tok; twinllm_unlock=")).toEqual([]);
    expect(unlockTokens(null)).toEqual([]);
  });

  test("a stray copy in either order: the page gate and a route both open", async () => {
    const { deps, sessions } = setup();
    sessions.open("actor-a", "0123456789abcdef", KEY, GOOD);
    const route = createWithUnlocked(() => deps)(async () => new Response("ok"));
    for (const header of [
      `twinllm_unlock=${GOOD}; twinllm_unlock=stale`,
      `twinllm_unlock=stale; twinllm_unlock=${GOOD}`,
    ]) {
      expect((await checkVault(deps, unlockTokens(header))).ok).toBe(true);
      expect((await route(request(header))).status).toBe(200);
    }
  });

  test("a stray copy with a narrower path: the page gets two, the route one, both open", async () => {
    const { deps, sessions } = setup();
    sessions.open("actor-a", "0123456789abcdef", KEY, GOOD);
    const route = createWithUnlocked(() => deps)(async () => new Response("ok"));
    // The browser sends the more specific path first.
    const page = await checkVault(
      deps,
      unlockTokens(`twinllm_unlock=stray; twinllm_unlock=${GOOD}`),
    );
    const api = await route(request(`twinllm_unlock=${GOOD}`));
    expect([page.ok, api.status]).toEqual([true, 200]);
  });

  test("no copy that matches opens nothing, for the page and the route alike", async () => {
    const { deps, sessions } = setup();
    sessions.open("actor-a", "0123456789abcdef", KEY, GOOD);
    const route = createWithUnlocked(() => deps)(async () => new Response("ok"));
    const header = "twinllm_unlock=one; twinllm_unlock=two";
    expect((await checkVault(deps, unlockTokens(header))).ok).toBe(false);
    expect((await route(request(header))).status).toBe(423);
  });

  test("a matching copy after many stray ones still opens", async () => {
    const { deps, sessions } = setup();
    sessions.open("actor-a", "0123456789abcdef", KEY, GOOD);
    const strays = Array.from({ length: 12 }, (_, n) => `twinllm_unlock=s${n}`);
    const header = [...strays, `twinllm_unlock=${GOOD}`].join("; ");
    expect(unlockTokens(header)).toHaveLength(13);
    expect((await checkVault(deps, unlockTokens(header))).ok).toBe(true);
  });

  test("a stray copy does not keep an idle session open", async () => {
    const { deps, sessions, advance, idleLocked } = setup();
    sessions.open("actor-a", "0123456789abcdef", KEY, GOOD);
    advance(IDLE);
    const header = `twinllm_unlock=stale; twinllm_unlock=${GOOD}`;
    expect(await checkVault(deps, unlockTokens(header))).toMatchObject({ status: 423 });
    expect(idleLocked).toEqual(["actor-a"]);
  });
});
