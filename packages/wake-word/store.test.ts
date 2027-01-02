import { describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { openWakeWordAsset } from "./store";

const cwd = mkdtempSync(join(tmpdir(), "wake-word-"));
mkdirSync(join(cwd, "data", "wake-word"), { recursive: true });
mkdirSync(join(cwd, "node_modules", "onnxruntime-web", "dist"), { recursive: true });
// A model at its pinned size, one cut short, and a runtime file.
writeFileSync(
  join(cwd, "data", "wake-word", "hey-buddy.onnx"),
  new Uint8Array(1_186_048),
);
writeFileSync(join(cwd, "data", "wake-word", "silero-vad.onnx"), new Uint8Array(10));
writeFileSync(
  join(cwd, "node_modules", "onnxruntime-web", "dist", "ort-wasm-simd-threaded.wasm"),
  new Uint8Array(4),
);
writeFileSync(join(cwd, "package.json"), "{}");

describe("openWakeWordAsset", () => {
  test("serves a fetched model at its pinned size", async () => {
    const asset = await openWakeWordAsset("hey-buddy.onnx", cwd);
    expect(asset?.bytes.length).toBe(1_186_048);
    expect(asset?.contentType).toBe("application/octet-stream");
  });

  test("a model cut short, or not fetched, is not served", async () => {
    expect(await openWakeWordAsset("silero-vad.onnx", cwd)).toBeNull();
    expect(await openWakeWordAsset("mel-spectrogram.onnx", cwd)).toBeNull();
  });

  test("serves the runtime's files from onnxruntime-web", async () => {
    expect(
      (await openWakeWordAsset("ort-wasm-simd-threaded.wasm", cwd))?.contentType,
    ).toBe("application/wasm");
  });

  test("any other name is refused, so nothing outside the list is read", async () => {
    for (const name of [
      "../package.json",
      "package.json",
      "toString",
      "ort.all.mjs",
      "",
    ]) {
      expect(await openWakeWordAsset(name, cwd)).toBeNull();
    }
  });
});
