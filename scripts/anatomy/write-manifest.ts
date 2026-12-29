/**
 * After `next build`: with TWINLLM_STANDALONE=1, writes
 * `.next/standalone/anatomy-manifest.json` for the Mac app (docs/mac-app.md,
 * "Anatomy files"), from the same pins `bun run anatomy:fetch` uses.
 * TWINLLM_ANATOMY_BUNDLED lists the ids the app ships inside itself
 * (comma-separated); every other file it downloads, or goes without.
 * TWINLLM_ANATOMY_WITHHELD lists the ids it may not download; unset, the
 * default ones (`WITHHELD_BY_DEFAULT`), and set empty, none.
 * Without TWINLLM_STANDALONE=1 it does nothing.
 */
import { writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  anatomyManifest,
  WITHHELD_BY_DEFAULT,
  parseIdList,
} from "../../packages/anatomy/app-manifest";
import { allPinnedFiles } from "../../packages/anatomy/pinned-files";

export const MANIFEST_FILE = "anatomy-manifest.json";

export type WriteDeps = Readonly<{
  env: Readonly<Record<string, string | undefined>>;
  root: string;
  writeFile: (path: string, text: string) => Promise<void>;
  log: (line: string) => void;
}>;

/** The path written, or null when this is not a standalone build. */
export const writeAnatomyManifest = async (deps: WriteDeps): Promise<string | null> => {
  if (deps.env.TWINLLM_STANDALONE !== "1") return null;
  const manifest = anatomyManifest(
    allPinnedFiles(),
    parseIdList(deps.env.TWINLLM_ANATOMY_BUNDLED),
    deps.env.TWINLLM_ANATOMY_WITHHELD === undefined
      ? WITHHELD_BY_DEFAULT
      : parseIdList(deps.env.TWINLLM_ANATOMY_WITHHELD),
  );
  const path = join(deps.root, ".next", "standalone", MANIFEST_FILE);
  await deps.writeFile(path, `${JSON.stringify(manifest, null, 2)}\n`);
  const count = (delivery: string) =>
    manifest.files.filter((file) => file.delivery === delivery).length;
  deps.log(
    `Anatomy manifest: ${count("bundled")} bundled, ${count("fetch")} to download, ${count("unavailable")} not in the app.`,
  );
  return path;
};

const isMain = Boolean((import.meta as { main?: boolean }).main);

if (isMain) {
  await writeAnatomyManifest({
    env: process.env,
    root: resolve(dirname(fileURLToPath(import.meta.url)), "../.."),
    writeFile: (path, text) => writeFile(path, text, { mode: 0o644 }),
    log: (line) => process.stdout.write(`${line}\n`),
  });
}
