import { describe, expect, test } from "bun:test";

import {
  isWakeWordId,
  WAKE_WORD_FILES,
  WAKE_WORD_IDS,
  WAKE_WORD_SHARED,
  WAKE_WORD_SOURCE,
  wakeWordFileName,
  wakeWordUrl,
} from "./manifest";

describe("the wake word's files", () => {
  test("every file is pinned by size and SHA-256 at one Hugging Face commit", () => {
    expect(WAKE_WORD_SOURCE.revision).toMatch(/^[0-9a-f]{40}$/);
    for (const file of Object.values(WAKE_WORD_FILES)) {
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(file.bytes).toBeGreaterThan(0);
      expect(wakeWordUrl(file)).toBe(
        `https://huggingface.co/benjamin-paine/hey-buddy/resolve/${WAKE_WORD_SOURCE.revision}/${file.source}`,
      );
    }
  });

  test("the shared models and one model per phrase, named by its id", () => {
    expect(Object.keys(WAKE_WORD_FILES).sort()).toEqual(
      [...Object.keys(WAKE_WORD_SHARED), ...WAKE_WORD_IDS.map(wakeWordFileName)].sort(),
    );
    expect(wakeWordFileName("hey-buddy")).toBe("hey-buddy.onnx");
  });

  test("only a listed phrase is a wake word", () => {
    expect(isWakeWordId("hey-buddy")).toBe(true);
    expect(isWakeWordId("hey-anyone")).toBe(false);
    expect(isWakeWordId("toString")).toBe(false);
  });

  test("names the licence the models need credited under", () => {
    expect(WAKE_WORD_SOURCE.attribution).toContain("CC BY 4.0");
    expect(WAKE_WORD_SOURCE.screenCredit).toContain("Benjamin Paine");
    expect(WAKE_WORD_SOURCE.screenCredit).toContain("CC\u00a0BY\u00a04.0");
  });
});
