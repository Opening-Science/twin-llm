import { describe, expect, test } from "bun:test";

import { parseServerEnv } from "./env";

const BASE = {
  NODE_ENV: "test",
  LOCAL_MVP: "true",
  AUTH_DISABLED: "true",
  LOCAL_ONLY: "true",
  DATA_MODE: "synthetic",
  LLM_PROVIDER: "ollama",
  DATABASE_URL: "postgresql://synthetic@localhost:1/none",
} as const;

const parseError = (source: NodeJS.ProcessEnv): string => {
  try {
    parseServerEnv(source);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("expected parseServerEnv to throw");
};

describe("OLLAMA_NUM_CTX", () => {
  test("defaults to 16384, also when blank", () => {
    expect(parseServerEnv(BASE).OLLAMA_NUM_CTX).toBe(16_384);
    expect(parseServerEnv({ ...BASE, OLLAMA_NUM_CTX: "" }).OLLAMA_NUM_CTX).toBe(16_384);
  });

  test("takes a larger whole number", () => {
    expect(parseServerEnv({ ...BASE, OLLAMA_NUM_CTX: "32768" }).OLLAMA_NUM_CTX).toBe(
      32_768,
    );
  });

  test("refuses Ollama's 4096 default and fractions", () => {
    expect(parseError({ ...BASE, OLLAMA_NUM_CTX: "4096" })).toContain(
      "  - OLLAMA_NUM_CTX: OLLAMA_NUM_CTX must be at least 8192",
    );
    expect(parseError({ ...BASE, OLLAMA_NUM_CTX: "16384.5" })).toContain(
      "  - OLLAMA_NUM_CTX: OLLAMA_NUM_CTX must be a whole number of tokens",
    );
  });
});

describe("OLLAMA_FIRST_BYTE_TIMEOUT_S and OLLAMA_IDLE_TIMEOUT_S", () => {
  test("default to 180 s and 120 s, also when blank", () => {
    const env = parseServerEnv(BASE);
    expect([env.OLLAMA_FIRST_BYTE_TIMEOUT_S, env.OLLAMA_IDLE_TIMEOUT_S]).toEqual([
      180, 120,
    ]);
    const blank = parseServerEnv({
      ...BASE,
      OLLAMA_FIRST_BYTE_TIMEOUT_S: "",
      OLLAMA_IDLE_TIMEOUT_S: "",
    });
    expect([blank.OLLAMA_FIRST_BYTE_TIMEOUT_S, blank.OLLAMA_IDLE_TIMEOUT_S]).toEqual([
      180, 120,
    ]);
  });

  test("take other whole numbers of seconds", () => {
    const env = parseServerEnv({
      ...BASE,
      OLLAMA_FIRST_BYTE_TIMEOUT_S: "600",
      OLLAMA_IDLE_TIMEOUT_S: "30",
    });
    expect([env.OLLAMA_FIRST_BYTE_TIMEOUT_S, env.OLLAMA_IDLE_TIMEOUT_S]).toEqual([
      600, 30,
    ]);
  });

  test("refuse zero and fractions", () => {
    expect(parseError({ ...BASE, OLLAMA_FIRST_BYTE_TIMEOUT_S: "0" })).toContain(
      "  - OLLAMA_FIRST_BYTE_TIMEOUT_S: OLLAMA_FIRST_BYTE_TIMEOUT_S must be above 0",
    );
    expect(parseError({ ...BASE, OLLAMA_IDLE_TIMEOUT_S: "1.5" })).toContain(
      "  - OLLAMA_IDLE_TIMEOUT_S: OLLAMA_IDLE_TIMEOUT_S must be a whole number of seconds",
    );
  });
});
