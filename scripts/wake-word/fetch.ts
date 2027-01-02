/**
 * Host CLI: download the kiosk's wake word models (`packages/wake-word/manifest.ts`).
 *
 * Usage (from repo root):
 *   bun run wake-word:fetch          # every file
 *   bun run wake-word:fetch --check  # report, download nothing
 *
 * Each file comes from a pinned Hugging Face commit, is read with a size cap
 * and checked against its pinned SHA-256, and only then written (to a
 * .partial file, renamed into place). A mismatch writes nothing. Hugging Face
 * serves large files through a redirect; only redirects to its own hosts are
 * followed. Files land in data/wake-word (gitignored).
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import {
  resolveWakeWordDir,
  WAKE_WORD_FILES,
  WAKE_WORD_SOURCE,
  type WakeWordFile,
  wakeWordUrl,
} from "../../packages/wake-word/manifest";

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

/** Hugging Face and its file hosts. */
export const isHuggingFaceHost = (host: string): boolean =>
  host === "huggingface.co" ||
  host.endsWith(".huggingface.co") ||
  host.endsWith(".hf.co");

const installed = async (path: string, file: WakeWordFile): Promise<boolean> => {
  try {
    const bytes = await readFile(path);
    return bytes.length === file.bytes && sha256(bytes) === file.sha256;
  } catch {
    return false;
  }
};

const download = async (file: WakeWordFile): Promise<Uint8Array> => {
  let url = wakeWordUrl(file);
  for (let hop = 0; hop < 5; hop += 1) {
    const response = await fetch(url, { redirect: "manual" });
    if (response.status >= 300 && response.status < 400) {
      const next = new URL(response.headers.get("location") ?? "", url);
      if (next.protocol !== "https:" || !isHuggingFaceHost(next.hostname)) {
        throw new Error(`refused a redirect to ${next.hostname}`);
      }
      url = next.toString();
      continue;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (declared > file.bytes) throw new Error(`larger than its pin (${declared} bytes)`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== file.bytes)
      throw new Error(`${bytes.length} bytes, pinned ${file.bytes}`);
    if (sha256(bytes) !== file.sha256) throw new Error("SHA-256 does not match its pin");
    return bytes;
  }
  throw new Error("too many redirects");
};

const main = async (): Promise<number> => {
  const check = process.argv.includes("--check");
  const dir = resolveWakeWordDir(process.cwd());
  await mkdir(dir, { recursive: true });
  let failed = 0;
  for (const [name, file] of Object.entries(WAKE_WORD_FILES)) {
    const path = join(dir, name);
    if (await installed(path, file)) {
      console.log(`ok       ${name}`);
      continue;
    }
    if (check) {
      console.log(`missing  ${name}`);
      failed += 1;
      continue;
    }
    try {
      const bytes = await download(file);
      await writeFile(`${path}.partial`, bytes);
      await rename(`${path}.partial`, path);
      console.log(`fetched  ${name} (${bytes.length} bytes)`);
    } catch (error) {
      await rm(`${path}.partial`, { force: true });
      console.error(
        `failed   ${name}: ${error instanceof Error ? error.message : String(error)}`,
      );
      failed += 1;
    }
  }
  console.log(`\n${WAKE_WORD_SOURCE.attribution}`);
  return failed === 0 ? 0 : 1;
};

if (Boolean((import.meta as { main?: boolean }).main)) process.exit(await main());
