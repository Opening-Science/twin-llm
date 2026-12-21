import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { resolveWakeWordDir, WAKE_WORD_FILES, WAKE_WORD_RUNTIME_FILES } from "./manifest";

/**
 * Reads a wake word file for `/api/wake-word/<file>`: one of the fetched
 * models, checked against its pinned size, or one of the model runtime's
 * files from `onnxruntime-web`. Any other name is null, so there is no path
 * to traverse. Null too when a model is not fetched yet.
 */

export type WakeWordAsset = Readonly<{
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
}>;

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  ".onnx": "application/octet-stream",
  ".wasm": "application/wasm",
  ".mjs": "text/javascript",
};

const contentType = (name: string): string =>
  CONTENT_TYPES[name.slice(name.lastIndexOf("."))] ?? "application/octet-stream";

const read = async (path: string): Promise<Uint8Array<ArrayBuffer> | null> => {
  try {
    return new Uint8Array(await readFile(path));
  } catch {
    return null;
  }
};

export const openWakeWordAsset = async (
  name: string,
  cwd: string = process.cwd(),
): Promise<WakeWordAsset | null> => {
  const model = Object.hasOwn(WAKE_WORD_FILES, name) ? WAKE_WORD_FILES[name] : undefined;
  if (model !== undefined) {
    const bytes = await read(join(resolveWakeWordDir(cwd), name));
    return bytes !== null && bytes.length === model.bytes
      ? { bytes, contentType: contentType(name) }
      : null;
  }
  if ((WAKE_WORD_RUNTIME_FILES as readonly string[]).includes(name)) {
    const bytes = await read(join(cwd, "node_modules", "onnxruntime-web", "dist", name));
    return bytes === null ? null : { bytes, contentType: contentType(name) };
  }
  return null;
};
