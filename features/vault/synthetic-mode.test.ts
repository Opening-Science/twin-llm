import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";

import { newDataKey, newKeyId, newRecoveryCode } from "@/infrastructure/vault-crypto";
import { vaultFilePath, writeVaultRecord } from "@/infrastructure/vault-file";
import { moduleMocker } from "@/tests/support/mock-module";
import { TEST_KDF_COST } from "@/tests/support/vault-kdf-cost";

import { sealRecord } from "./vault-service";

/**
 * Only real data has a lock. A synthetic install, and so every demo and the
 * kiosk, never shows a passphrase page, a fingerprint page or a lock button:
 * not even with a key file and a saved passkey in its state folder, at the
 * one address where a passkey works. Each check runs in personal mode too,
 * where the lock must be there, so none of them can pass by finding nothing.
 */

const HOST = "localhost:3000";
const ACTOR = "synthetic-mode-actor";
const STATUS = "app/api/vault/status/route.ts";
const mockModuleForFile = moduleMocker({ mock, afterAll });
await mockModuleForFile("next/headers", {
  headers: async () => new Headers({ host: HOST }),
});
await mockModuleForFile("next/navigation", { useRouter: () => ({ refresh: () => {} }) });
await mockModuleForFile("@/infrastructure/auth-actor", {
  resolveActorId: async () => ACTOR,
});

const { resetServerEnvCacheForTests } = await import("@/infrastructure/env");
const { vaultShellState } = await import("@/infrastructure/vault-runtime");
const { lockedScreen, unlockerSection } = await import("./page-gate");
const { myPasskeyState, myUnlockers } = await import("./vault-ports");

const originalEnv = { ...process.env };
const STATE_DIR = mkdtempSync(join(tmpdir(), "twinllm-synthetic-mode-"));

const inMode = (mode: "synthetic" | "personal") => {
  Object.assign(process.env, {
    DATABASE_URL: "postgresql://synthetic:synthetic@127.0.0.1:9/synthetic",
    DATA_MODE: mode,
    LOCAL_MVP: "true",
    AUTH_DISABLED: "true",
    LOCAL_USER_ID: ACTOR,
    LLM_PROVIDER: "ollama",
    TWINLLM_STATE_DIR: STATE_DIR,
    PORT: "3000",
  });
  resetServerEnvCacheForTests();
};

beforeAll(async () => {
  const sealed = await sealRecord({
    actorId: ACTOR,
    keyId: newKeyId(),
    dek: newDataKey(),
    passphrase: "synthetic passphrase one",
    recoveryCode: newRecoveryCode(),
    createdAt: "2026-12-01T00:00:00.000Z",
    now: new Date("2026-12-01T00:00:00.000Z"),
    argon2: false,
    kdfCost: TEST_KDF_COST,
  });
  const { kdf: _kdf, ...wrapped } = sealed.passphrase;
  const record = {
    ...sealed,
    unlockers: [
      {
        kind: "passkey" as const,
        id: "0123456789abcdef",
        name: "Synthetic passkey",
        createdAt: sealed.createdAt,
        salt: "A".repeat(43),
        keys: [{ keyId: sealed.keyId, ...wrapped }],
        credentialId: "A".repeat(43),
        publicKey: "A".repeat(120),
        algorithm: -7 as const,
        prfInput: "A".repeat(43),
      },
    ],
    passphraseTypedAt: new Date().toISOString(),
  };
  await writeVaultRecord(STATE_DIR, ACTOR, record, null);
});

afterAll(() => {
  rmSync(STATE_DIR, { recursive: true, force: true });
  for (const key of Object.keys(process.env)) {
    if (!(key in originalEnv)) Reflect.deleteProperty(process.env, key);
  }
  Object.assign(process.env, originalEnv);
  resetServerEnvCacheForTests();
});

const sources = (pattern: string): string[] =>
  [...new Bun.Glob(pattern).scanSync(".")].filter((path) => !/\.test\.tsx?$/.test(path));

describe("where a lock may appear", () => {
  test("no page is replaced by the passphrase or fingerprint page on synthetic data", async () => {
    inMode("synthetic");
    expect(await lockedScreen()).toBe(null);
    inMode("personal");
    expect(await lockedScreen()).not.toBe(null);
  });

  test("Settings has no fingerprint section, and a saved passkey is not offered", async () => {
    inMode("synthetic");
    expect(await unlockerSection()).toBe(null);
    expect(await myPasskeyState()).toBe("none");
    expect(await myUnlockers()).toEqual([]);
    inMode("personal");
    expect(await unlockerSection()).not.toBe(null);
    expect(await myPasskeyState()).not.toBe("none");
    expect(await myUnlockers()).toHaveLength(1);
  });

  test("the sidebar counts as open and has no lock button", async () => {
    inMode("synthetic");
    expect(await vaultShellState()).toEqual({ personal: false, unlocked: true });
    inMode("personal");
    expect(await vaultShellState()).toEqual({ personal: true, unlocked: false });
    const layout = readFileSync("app/(shell)/layout.tsx", "utf8");
    for (const control of ["LockButton", "ForgetWhenLocked"]) {
      expect(layout.split(`<${control}`)).toHaveLength(2);
      expect(layout).toContain(`{vault.personal && <${control}`);
    }
  });

  test("every vault route refuses on synthetic data, sets no cookie and leaves the file", async () => {
    const before = readFileSync(vaultFilePath(STATE_DIR, ACTOR), "utf8");
    const routes = sources("app/api/vault/**/route.ts");
    expect(routes.length).toBeGreaterThanOrEqual(12);
    inMode("synthetic");
    const answers: Readonly<{ path: string; status: number; cookie: string | null }>[] =
      [];
    for (const path of routes) {
      const route = (await import(`@/${path}`)) as Record<string, unknown>;
      for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
        const handler = route[method];
        if (typeof handler !== "function") continue;
        const request = new Request(`http://${HOST}/api/vault`, {
          method,
          headers: { host: HOST, "content-type": "application/json" },
          ...(method === "GET" ? {} : { body: "{}" }),
        });
        const params = Promise.resolve({ id: "0123456789abcdef" });
        const response = (await handler(request, { params })) as Response;
        const cookie = response.headers.get("set-cookie");
        answers.push({ path, status: response.status, cookie });
        // The one route that answers says that there is no lock here.
        if (path === STATUS)
          expect(await response.json()).toEqual({ status: "synthetic" });
      }
    }
    for (const { path, status, cookie } of answers) {
      expect([path, status, cookie]).toEqual([path, path === STATUS ? 200 : 404, null]);
    }
    expect(answers.length).toBeGreaterThanOrEqual(routes.length);
    expect(readFileSync(vaultFilePath(STATE_DIR, ACTOR), "utf8")).toBe(before);
  });

  test("the lock's pages and buttons are drawn from these places only", () => {
    const drawn = [...sources("app/**/*.tsx"), ...sources("features/**/*.tsx")]
      .filter((path) =>
        /<(VaultScreen|UnlockerSettings|FingerprintOffer|LockButton|ForgetWhenLocked)\b/.test(
          readFileSync(path, "utf8"),
        ),
      )
      .sort();
    expect(drawn).toEqual([
      "app/(shell)/layout.tsx",
      "features/vault/page-gate.tsx",
      "features/vault/vault-screen.tsx",
    ]);
  });

  test("the kiosk has no lock in either mode", () => {
    for (const path of [
      ...sources("app/kiosk/**/*.tsx"),
      ...sources("features/digital-twin/kiosk/**/*.{ts,tsx}"),
    ]) {
      expect(readFileSync(path, "utf8")).not.toMatch(/features\/vault|lockedScreen/);
    }
  });
});
