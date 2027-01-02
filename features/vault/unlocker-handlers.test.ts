import { describe, expect, test } from "bun:test";

import { createVaultChallenges } from "@/infrastructure/vault-challenges";
import { type VaultRead, type VaultRecord } from "@/infrastructure/vault-file";
import { createVaultSessions } from "@/infrastructure/vault-session";
import { syntheticPasskey } from "@/tests/support/synthetic-passkey";
import { TEST_KDF_COST } from "@/tests/support/vault-kdf-cost";

import { createUnlockerHandlers, passkeyOrigin } from "./unlocker-handlers";
import {
  createVaultHandlers,
  unlockCookie,
  type VaultHandlerDeps,
} from "./vault-handlers";

const ACTOR = "actor-synthetic";
const PASSPHRASE = "synthetic passphrase one";

const harness = (mode: "synthetic" | "personal" = "personal") => {
  let stored: VaultRecord | null = null;
  let tokens = 0;
  const logged: string[] = [];
  const sessions = createVaultSessions(() => 1_000_000);
  const challenges = createVaultChallenges(() => 1_000_000);
  const service = () => ({
    read: async (): Promise<VaultRead> =>
      stored === null ? { kind: "missing" } : { kind: "found", record: stored },
    write: async (_actor: string, record: VaultRecord) => {
      stored = record;
    },
    sessions,
    audit: async () => undefined,
    now: () => new Date(1_000_000),
    argon2: true,
    kdfCost: TEST_KDF_COST,
    newToken: () => `token-${++tokens}`,
    challenges,
    idleMs: 15 * 60_000,
    port: 3000,
    bootedAt: () => new Date(0),
  });
  const deps: VaultHandlerDeps = {
    dataMode: () => mode,
    actorId: async () => ACTOR,
    service,
    sessions: () => sessions,
    idleMs: () => 15 * 60_000,
    setupState: async () => (stored === null ? "not-set-up" : "set-up"),
    onIdleLock: async () => undefined,
    logError: (message, name) => {
      logged.push(`${message} ${name}`);
    },
    signedIn: () => false,
  };
  return {
    vault: createVaultHandlers(deps),
    unlockers: createUnlockerHandlers({ ...deps, service }),
    sessions,
    logged,
  };
};

const post = (body: unknown, cookie?: string, host = "localhost:3000") =>
  new Request("http://localhost:3000/api/vault/unlockers", {
    method: "POST",
    headers: {
      host,
      "content-type": "application/json",
      ...(cookie ? { cookie: `twinllm_unlock=${cookie}` } : {}),
    },
    body: JSON.stringify(body),
  });

const bodyOf = async (response: Response) =>
  (await response.json()) as Record<string, unknown>;

describe("where a passkey can work", () => {
  const at = (host: string, headers: Readonly<Record<string, string>> = {}) =>
    passkeyOrigin(
      new Request("http://localhost:3000/", { headers: { host, ...headers } }),
    );

  test("at localhost only, on the port and scheme of this page", () => {
    expect(at("localhost:3000")).toBe("http://localhost:3000");
    expect(at("LOCALHOST:3000")).toBe("http://localhost:3000");
    expect(at("localhost:3000", { "x-forwarded-proto": "https" })).toBe(
      "https://localhost:3000",
    );
    expect(at("127.0.0.1:3000")).toBe(null);
    expect(at("[::1]:3000")).toBe(null);
    expect(at("localhost.example.test")).toBe(null);
  });
});

describe("the unlockers' routes", () => {
  test("add, list, unlock and remove a passkey, through the routes", async () => {
    const { vault, unlockers } = harness();
    await vault.setup(post({ passphrase: PASSPHRASE }));
    const passkey = syntheticPasskey();
    const ready = await bodyOf(
      await unlockers.beginAdd(post({ kind: "passkey" }, "token-1")),
    );
    expect(Object.keys(ready).sort()).toEqual(["challenge", "known", "prfInput"]);
    const created = passkey.create(String(ready.challenge), String(ready.prfInput));
    const added = await unlockers.add(
      post({ kind: "passkey", name: "This Mac", ...created }, "token-1"),
    );
    expect(added.status).toBe(200);
    const listed = await bodyOf(await unlockers.list(post({}, "token-1")));
    const [entry] = listed.unlockers as readonly Record<string, unknown>[];
    expect(Object.keys(entry ?? {}).sort()).toEqual(["createdAt", "id", "kind", "name"]);

    await vault.lock(post({}, "token-1"));
    const asked = await bodyOf(await unlockers.beginPasskey(post({})));
    expect(Object.keys(asked).sort()).toEqual(["challenge", "credentialIds", "prfInput"]);
    const answer = passkey.get(String(asked.challenge), String(asked.prfInput));
    const opened = await unlockers.passkey(post(answer));
    expect(opened.headers.get("set-cookie")).toBe(unlockCookie("token-2", false));
    expect(await bodyOf(opened)).toEqual({ status: "unlocked" });
    const removed = await unlockers.remove(post({}, "token-2"), String(entry?.id));
    expect(await bodyOf(removed)).toEqual({ status: "removed" });
  });

  test("listing, adding and removing need this browser's own open session", async () => {
    const { vault, unlockers } = harness();
    await vault.setup(post({ passphrase: PASSPHRASE }));
    for (const response of [
      await unlockers.list(post({})),
      await unlockers.beginAdd(post({ kind: "passkey", passphrase: PASSPHRASE })),
      await unlockers.add(post({ kind: "device" }, "token-wrong")),
      await unlockers.remove(post({}), "0123456789abcdef"),
    ]) {
      expect(response.status).toBe(423);
      expect((await bodyOf(response)).code).toBe("locked");
    }
  });

  test("a passkey is not offered at 127.0.0.1; an app is", async () => {
    const { vault, unlockers } = harness();
    await vault.setup(post({ passphrase: PASSPHRASE }));
    const at = "127.0.0.1:3000";
    const passkey = await unlockers.beginAdd(post({ kind: "passkey" }, "token-1", at));
    expect(passkey.status).toBe(404);
    expect((await unlockers.beginPasskey(post({}, undefined, at))).status).toBe(404);
    const device = await unlockers.beginAdd(post({ kind: "device" }, "token-1", at));
    expect(Object.keys(await bodyOf(device)).sort()).toEqual(["challenge", "id"]);
  });

  test("synthetic mode has nothing to unlock, and odd bodies are refused plainly", async () => {
    const synthetic = harness("synthetic").unlockers;
    expect((await synthetic.beginPasskey(post({}))).status).toBe(404);
    expect((await synthetic.device(post({}))).status).toBe(404);
    const { vault, unlockers, logged } = harness();
    await vault.setup(post({ passphrase: PASSPHRASE }));
    for (const response of [
      await unlockers.beginAdd(post({ kind: "face" }, "token-1")),
      await unlockers.add(post({ kind: "passkey", name: "x" }, "token-1")),
      await unlockers.remove(post({}, "token-1"), "../other"),
      await unlockers.passkey(post({ prf: "AAAA" })),
      await unlockers.beginDevice(post({ id: "no" })),
      await unlockers.device(post({ id: "0123456789abcdef" })),
    ]) {
      expect(response.status).toBe(400);
    }
    expect(logged).toEqual([]);
  });
});
