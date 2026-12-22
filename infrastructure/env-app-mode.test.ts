import { describe, expect, test } from "bun:test";

import { isAppMode, parseServerEnv } from "./env";

// A synthetic key, 64 characters, as the Mac app makes one per launch.
const KEY = "a".repeat(64);

const APP = {
  NODE_ENV: "production",
  AUTH_DISABLED: "true",
  TWINLLM_APP: "1",
  TWINLLM_LAUNCH_TOKEN: KEY,
  HOSTNAME: "127.0.0.1",
  DATABASE_URL: "postgresql://synthetic@localhost:1/none",
} as const;

const failureOf = (source: NodeJS.ProcessEnv): string => {
  try {
    parseServerEnv(source);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
};

describe("the Mac app's server (TWINLLM_APP=1)", () => {
  test("starts in production with auth off, on loopback, behind its key", () => {
    const env = parseServerEnv({ ...APP });
    expect(isAppMode(env)).toBe(true);
    expect(env.AUTH_DISABLED).toBe(true);
  });

  test("is local only by default, with the model on this machine", () => {
    const env = parseServerEnv({ ...APP });
    expect(env.LOCAL_ONLY).toBe(true);
    expect(env.LLM_PROVIDER).toBe("ollama");
  });

  test.each(["127.0.0.1", "::1", "localhost"])("listens on %s", (host) => {
    expect(failureOf({ ...APP, HOSTNAME: host })).toBe("");
  });

  test.each([
    ["no key", { TWINLLM_LAUNCH_TOKEN: undefined }, "TWINLLM_LAUNCH_TOKEN"],
    ["a short key", { TWINLLM_LAUNCH_TOKEN: "a".repeat(31) }, "TWINLLM_LAUNCH_TOKEN"],
    ["no address", { HOSTNAME: undefined }, "HOSTNAME"],
    ["every address", { HOSTNAME: "0.0.0.0" }, "HOSTNAME"],
    ["another machine's address", { HOSTNAME: "192.168.1.20" }, "HOSTNAME"],
    ["LOCAL_ONLY=false", { LOCAL_ONLY: "false" }, "LOCAL_ONLY"],
    [
      "the Synthea host's override",
      { ALLOW_AUTH_DISABLED_IN_PRODUCTION: "true" },
      "ALLOW_AUTH_DISABLED_IN_PRODUCTION",
    ],
    ["auth on", { AUTH_DISABLED: undefined }, "TWINLLM_APP"],
    [
      "cloud analytics",
      { NEXT_PUBLIC_POSTHOG_KEY: "phc_synthetic" },
      "NEXT_PUBLIC_POSTHOG_KEY",
    ],
    ["Clerk", { CLERK_SECRET_KEY: "sk_test_synthetic" }, "CLERK_SECRET_KEY"],
  ] as const)("refuses %s", (_name, change, path) => {
    const message = failureOf({ ...APP, ...change });
    expect(message).toContain(path);
  });

  test("never names the key in its errors", () => {
    const short = "b".repeat(31);
    expect(failureOf({ ...APP, TWINLLM_LAUNCH_TOKEN: short })).not.toContain(short);
  });

  test("off by default, and auth off outside it still needs the override", () => {
    const { TWINLLM_APP: _app, ...withoutApp } = APP;
    const rest = { ...withoutApp, LLM_PROVIDER: "ollama" };
    expect(failureOf({ ...rest, NODE_ENV: "development" })).toBe("");
    expect(isAppMode(parseServerEnv({ ...rest, NODE_ENV: "development" }))).toBe(false);
    expect(failureOf({ ...rest })).toContain(
      "LOCAL_MVP/AUTH_DISABLED is refused when NODE_ENV=production",
    );
  });

  test("accepts only 1 or 0", () => {
    expect(failureOf({ ...APP, TWINLLM_APP: "true" })).toContain("TWINLLM_APP");
    expect(failureOf({ ...APP, TWINLLM_APP: "0" })).toContain("AUTH_DISABLED");
  });
});
