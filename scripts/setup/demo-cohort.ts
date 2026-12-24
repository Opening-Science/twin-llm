/**
 * The demo people for `setup:local` (plan.ts, "demo"): the pinned release
 * archive (DEMO_COHORT_ARCHIVE), downloaded and checked here, then loaded by
 * `demo:load --from-archive`, which checks it again and unpacks it. Kept apart
 * from the evaluation cohort's download on purpose: nothing here reads or
 * writes that cohort.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { DEMO_COHORT_ARCHIVE } from "../../infrastructure/local-artefacts";
import { RIGGED_RELEASE_HOSTS } from "../../packages/anatomy/rigged-bodies";
import { runCommand, SetupBlocked, SetupError } from "./cohort-load";
import { fetchEvalArchive, type ReleasePin } from "./eval-cohort-download";
import { DEMO_COHORT_ID, SETUP_COMMAND } from "./plan";

/** The release asset as `fetchEvalArchive` takes it: the same pinned-download rules. */
export const DEMO_RELEASE: ReleasePin & Readonly<{ downloadDir: string }> = {
  ...DEMO_COHORT_ARCHIVE,
  redirectHosts: RIGGED_RELEASE_HOSTS,
};

/** The command that loads the checked archive into the warehouse. */
export const DEMO_LOAD_COMMAND = [
  "bun",
  "run",
  "demo:load",
  "--",
  "--from-archive",
] as const;

/** The checklist line when the archive cannot be had: what to do instead. Pure. */
export const demoUnavailableMessage = (message: string): string =>
  `${message}. Run ${SETUP_COMMAND} again later, or build the same people with Synthea: bun run demo:load (needs Java)`;

export const loadDemoCohort = async (root: string): Promise<string> => {
  const archive = join(root, DEMO_RELEASE.downloadDir, DEMO_RELEASE.archive);
  await mkdir(dirname(archive), { recursive: true });
  process.stdout.write(
    `\nRelease ${DEMO_RELEASE.tag}: ${DEMO_RELEASE.archive} (${(DEMO_RELEASE.archiveBytes / 1e6).toFixed(1)} MB) …\n`,
  );
  const got = await fetchEvalArchive(archive, DEMO_RELEASE, {
    fetch: (url, init) => fetch(url, init),
    readFile: async (path) => {
      try {
        return new Uint8Array(await readFile(path));
      } catch {
        return null;
      }
    },
    writeFileAtomic: async (path, bytes) => {
      const partial = `${path}.partial`;
      try {
        await writeFile(partial, bytes);
        await rename(partial, path);
      } catch (error) {
        await rm(partial, { force: true });
        throw error;
      }
    },
    sha256: (bytes) => createHash("sha256").update(bytes).digest("hex"),
  });
  if (got.kind === "not-published" || got.kind === "failed")
    throw new SetupBlocked(demoUnavailableMessage(got.message));
  if (!runCommand(root, DEMO_LOAD_COMMAND))
    throw new SetupError("demo:load --from-archive failed; see its output above");
  return `${DEMO_COHORT_ID} loaded from release ${DEMO_RELEASE.tag}, SHA-256 as pinned`;
};
