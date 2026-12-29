/**
 * Host CLI: download the pinned reference-anatomy atlases, synthetic demo bodies
 * and their rigged variants.
 *
 * Usage (from repo root):
 *   bun run anatomy:fetch                         # everything
 *   bun run anatomy:fetch --atlas hra-f           # one atlas
 *   bun run anatomy:fetch --demo anny-adult-f     # one synthetic demo body
 *   bun run anatomy:fetch --rigged anny-adult-f   # one rigged demo body
 *   bun run anatomy:fetch --skip-rigged           # everything but the rigged bodies
 *   bun run anatomy:fetch --effect glucose-particles  # one anatomy effect
 *   bun run anatomy:fetch --skeleton s0859        # the s0859 ribcage (CC BY 4.0)
 *   bun run anatomy:fetch --nerves hra-f          # one atlas's peripheral nerves (CC BY-SA 4.0)
 *   bun run anatomy:fetch --brain hra-f           # one atlas's brain regions (CC BY 4.0)
 *   bun run anatomy:fetch --check                 # report, download nothing
 *
 * Each file is read with a size cap, checked against its pinned SHA-256, and
 * only then written (to a .partial file, renamed into place). A mismatch writes
 * nothing. Files land in ANATOMY_DATA_DIR (default data/anatomy, gitignored).
 * Atlases, brain regions and demo bodies come from fixed URLs and must not redirect. The
 * rigged bodies are assets of this repository's anatomy-rigged-v1 release,
 * which GitHub serves through a redirect; only redirects to GitHub's own hosts
 * are followed. Anatomy effects come the same way from the anatomy-effects-v1
 * release. When a rigged body cannot be downloaded, `bun run
 * anatomy:bake-rigged` bakes it locally (needs uv).
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  BRAIN_ATLAS_IDS,
  BRAINS,
  isBrainAtlasId,
  type BrainAtlasId,
  type BrainEntry,
} from "../../packages/anatomy/brain";
import {
  DEMO_BODIES,
  DEMO_BODY_IDS,
  isDemoBodyId,
  type DemoBodyEntry,
  type DemoBodyId,
} from "../../packages/anatomy/demo-bodies";
import {
  ATLAS_IDS,
  ATLASES,
  isAtlasId,
  type AtlasEntry,
  type AtlasId,
} from "../../packages/anatomy/manifest";
import {
  EFFECT_IDS,
  EFFECTS,
  isEffectId,
  type EffectEntry,
  type EffectId,
} from "../../packages/anatomy/effects";
import { resolveAnatomyDir } from "../../packages/anatomy/paths";
import {
  atlasPin,
  brainPin,
  demoBodyPin,
  effectPin,
  type PinnedFile,
  nervePin,
  riggedPin,
  skeletonPin,
} from "../../packages/anatomy/pinned-files";
import {
  isNerveAtlasId,
  NERVE_ATLAS_IDS,
  NERVES,
  type NerveAtlasId,
  type NerveEntry,
} from "../../packages/anatomy/nerves";
import { S0859_PIN, S0859_URL } from "../../packages/anatomy/skeletons";
import {
  RIGGED_BODIES,
  type RiggedBodyEntry,
} from "../../packages/anatomy/rigged-bodies";
import {
  type FetchFn,
  fetchPinned,
  readBounded,
  RedirectRefusedError,
  TooLargeError,
} from "../release/pinned-fetch";

export type FetchIo = Readonly<{
  stdout: { write: (chunk: string) => void };
  stderr: { write: (chunk: string) => void };
}>;

export type FetchDeps = Readonly<{
  fetch: FetchFn;
  /** The file's bytes, or null when it does not exist. */
  readFile: (path: string) => Promise<Uint8Array | null>;
  writeFileAtomic: (path: string, bytes: Uint8Array) => Promise<void>;
  mkdir: (dir: string) => Promise<void>;
  sha256: (bytes: Uint8Array) => string;
  dir: string;
  atlases?: Readonly<Record<AtlasId, AtlasEntry>>;
  demoBodies?: Readonly<Record<DemoBodyId, DemoBodyEntry>>;
  riggedBodies?: Readonly<Record<DemoBodyId, RiggedBodyEntry>>;
  effects?: Readonly<Record<EffectId, EffectEntry>>;
  /** The s0859 skeleton build's pin and URL (packages/anatomy/skeletons.ts). */
  skeleton?: Readonly<{ fileName: string; sha256: string; url: string | null }>;
  /** The peripheral nerve files' pins and URLs (packages/anatomy/nerves.ts). */
  nerves?: Readonly<Record<NerveAtlasId, NerveEntry>>;
  /** The brain region files' pins and URLs (packages/anatomy/brain.ts). */
  brains?: Readonly<Record<BrainAtlasId, BrainEntry>>;
}>;

export const SKELETON_IDS = ["s0859"] as const;

const BODYPARTS3D_NOTE =
  "BodyParts3D: published by DBCLS under CC BY 4.0, earlier CC BY-SA 2.1 JP (docs/anatomy.md).";

const megabytes = (bytes: number): string => `${(bytes / 1_000_000).toFixed(1)} MB`;

type Args = Readonly<{
  ids: readonly string[];
  demoIds: readonly string[];
  riggedIds: readonly string[];
  effectIds: readonly string[];
  skeletonIds: readonly string[];
  nerveIds: readonly string[];
  brainIds: readonly string[];
  check: boolean;
  skipRigged: boolean;
}>;

const parseArgs = (argv: readonly string[]): Args => {
  const ids: string[] = [];
  const demoIds: string[] = [];
  const riggedIds: string[] = [];
  const effectIds: string[] = [];
  const skeletonIds: string[] = [];
  const nerveIds: string[] = [];
  const brainIds: string[] = [];
  let check = false;
  let skipRigged = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--check") check = true;
    else if (argv[i] === "--skip-rigged") skipRigged = true;
    else if (argv[i] === "--atlas") {
      ids.push(argv[i + 1] ?? "");
      i += 1;
    } else if (argv[i] === "--demo") {
      demoIds.push(argv[i + 1] ?? "");
      i += 1;
    } else if (argv[i] === "--rigged") {
      riggedIds.push(argv[i + 1] ?? "");
      i += 1;
    } else if (argv[i] === "--effect") {
      effectIds.push(argv[i + 1] ?? "");
      i += 1;
    } else if (argv[i] === "--skeleton") {
      skeletonIds.push(argv[i + 1] ?? "");
      i += 1;
    } else if (argv[i] === "--nerves") {
      nerveIds.push(argv[i + 1] ?? "");
      i += 1;
    } else if (argv[i] === "--brain") {
      brainIds.push(argv[i + 1] ?? "");
      i += 1;
    }
  }
  return {
    ids,
    demoIds,
    riggedIds,
    effectIds,
    skeletonIds,
    nerveIds,
    brainIds,
    check,
    skipRigged,
  };
};

type Outcome = "installed" | "present" | "missing" | "failed";

const fetchOne = async (
  entry: PinnedFile,
  check: boolean,
  io: FetchIo,
  deps: FetchDeps,
): Promise<Outcome> => {
  const path = join(deps.dir, entry.fileName);
  const existing = await deps.readFile(path);
  if (existing && deps.sha256(existing) === entry.sha256) {
    io.stdout.write(`${entry.name}: already installed.\n`);
    return "present";
  }
  if (check) {
    io.stdout.write(`${entry.name}: not installed.\n`);
    return "missing";
  }

  const fallback = entry.fallback ? ` ${entry.fallback}` : "";
  if (entry.url === null) {
    io.stderr.write(
      `${entry.name}: ${existing ? "does not match its pin" : `not in ${deps.dir}`}.${fallback}\n`,
    );
    return "missing";
  }
  let response: Response;
  try {
    response = await fetchPinned(deps.fetch, entry.url, entry.redirectHosts);
  } catch (error) {
    io.stderr.write(
      error instanceof RedirectRefusedError
        ? `Could not download ${entry.name}: redirected somewhere unexpected; nothing written.${fallback}\n`
        : `Could not download ${entry.name}.${fallback}\n`,
    );
    return "failed";
  }
  if (!response.ok) {
    io.stderr.write(
      `Could not download ${entry.name} (HTTP ${response.status}).${fallback}\n`,
    );
    return "failed";
  }

  let bytes: Uint8Array;
  try {
    bytes = await readBounded(response, entry.bytes);
  } catch (error) {
    io.stderr.write(
      error instanceof TooLargeError
        ? `${entry.name} is larger than its pin; nothing written.\n`
        : `Could not download ${entry.name}.\n`,
    );
    return "failed";
  }
  if (
    (!entry.sizeIsCap && bytes.byteLength !== entry.bytes) ||
    deps.sha256(bytes) !== entry.sha256
  ) {
    io.stderr.write(`Checksum mismatch for ${entry.name}; nothing written.\n`);
    return "failed";
  }

  try {
    await deps.mkdir(dirname(path));
    await deps.writeFileAtomic(path, bytes);
  } catch {
    io.stderr.write(`Could not write ${entry.name} to ${deps.dir}.\n`);
    return "failed";
  }
  io.stdout.write(`${entry.name}: installed (${megabytes(bytes.byteLength)}).\n`);
  return "installed";
};

export const runAnatomyFetch = async (
  argv: readonly string[],
  io: FetchIo,
  deps: FetchDeps,
): Promise<number> => {
  const atlases = deps.atlases ?? ATLASES;
  const demoBodies = deps.demoBodies ?? DEMO_BODIES;
  const riggedBodies = deps.riggedBodies ?? RIGGED_BODIES;
  const effects = deps.effects ?? EFFECTS;
  const skeleton = deps.skeleton ?? { ...S0859_PIN, url: S0859_URL };
  const nerves = deps.nerves ?? NERVES;
  const brains = deps.brains ?? BRAINS;
  const {
    ids,
    demoIds,
    riggedIds,
    effectIds,
    skeletonIds,
    nerveIds,
    brainIds,
    check,
    skipRigged,
  } = parseArgs(argv);
  const unknownBrain = brainIds.find((id) => !isBrainAtlasId(id));
  if (unknownBrain !== undefined) {
    io.stderr.write(
      `No brain region file for "${unknownBrain}". Known: ${BRAIN_ATLAS_IDS.join(", ")}.\n`,
    );
    return 2;
  }
  const unknownNerves = nerveIds.find((id) => !isNerveAtlasId(id));
  if (unknownNerves !== undefined) {
    io.stderr.write(
      `No nerve file for "${unknownNerves}". Known: ${NERVE_ATLAS_IDS.join(", ")}.\n`,
    );
    return 2;
  }
  const unknownSkeleton = skeletonIds.find(
    (id) => !(SKELETON_IDS as readonly string[]).includes(id),
  );
  if (unknownSkeleton !== undefined) {
    io.stderr.write(
      `Unknown skeleton "${unknownSkeleton}". Known: ${SKELETON_IDS.join(", ")}.\n`,
    );
    return 2;
  }
  const unknown = ids.find((id) => !isAtlasId(id));
  if (unknown !== undefined) {
    io.stderr.write(`Unknown atlas "${unknown}". Known: ${ATLAS_IDS.join(", ")}.\n`);
    return 2;
  }
  const unknownDemo = [...demoIds, ...riggedIds].find((id) => !isDemoBodyId(id));
  if (unknownDemo !== undefined) {
    io.stderr.write(
      `Unknown demo body "${unknownDemo}". Known: ${DEMO_BODY_IDS.join(", ")}.\n`,
    );
    return 2;
  }
  const unknownEffect = effectIds.find((id) => !isEffectId(id));
  if (unknownEffect !== undefined) {
    io.stderr.write(
      `Unknown effect "${unknownEffect}". Known: ${EFFECT_IDS.join(", ")}.\n`,
    );
    return 2;
  }
  // No selection means everything; naming only atlases (or only demo bodies) fetches just those.
  // The ribcage, the nerves and the brain regions join "everything" when they have a download.
  const everything =
    ids.length === 0 &&
    demoIds.length === 0 &&
    riggedIds.length === 0 &&
    effectIds.length === 0 &&
    skeletonIds.length === 0 &&
    nerveIds.length === 0 &&
    brainIds.length === 0;
  const rigged = everything ? (skipRigged ? [] : DEMO_BODY_IDS) : riggedIds;
  const selected: readonly PinnedFile[] = [
    ...(everything ? ATLAS_IDS : ids.filter(isAtlasId)).map((id) =>
      atlasPin(atlases[id]),
    ),
    ...(everything ? DEMO_BODY_IDS : demoIds.filter(isDemoBodyId)).map((id) =>
      demoBodyPin(demoBodies[id]),
    ),
    ...rigged.filter(isDemoBodyId).map((id) => riggedPin(riggedBodies[id])),
    ...(everything ? EFFECT_IDS : effectIds.filter(isEffectId)).map((id) =>
      effectPin(effects[id]),
    ),
    ...(skeletonIds.length > 0 || (everything && skeleton.url)
      ? [skeletonPin(skeleton)]
      : []),
    ...(everything
      ? NERVE_ATLAS_IDS.filter((id) => nerves[id].url)
      : nerveIds.filter(isNerveAtlasId)
    ).map((id) => nervePin(nerves[id])),
    ...(everything
      ? BRAIN_ATLAS_IDS.filter((id) => brains[id].url)
      : brainIds.filter(isBrainAtlasId)
    ).map((id) => brainPin(brains[id])),
  ];

  const outcomes: Outcome[] = [];
  for (const entry of selected) {
    outcomes.push(await fetchOne(entry, check, io, deps));
  }

  const ready = selected.filter(
    (_, i) => outcomes[i] === "installed" || outcomes[i] === "present",
  );
  if (ready.length > 0) {
    io.stdout.write("\nCredit wherever these models are shown:\n");
    for (const attribution of new Set(ready.map((entry) => entry.attribution))) {
      io.stdout.write(`  ${attribution}\n`);
    }
    // The particle effect is a BodyParts3D derivative and carries the same note.
    if (
      ready.some(
        (entry) => entry.id === "bodyparts3d" || entry.id === "glucose-particles",
      )
    ) {
      io.stdout.write(`${BODYPARTS3D_NOTE}\n`);
    }
  }

  return outcomes.some((outcome) => outcome === "failed" || outcome === "missing")
    ? 1
    : 0;
};

const isMain = Boolean((import.meta as { main?: boolean }).main);

if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const code = await runAnatomyFetch(process.argv.slice(2), process, {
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
    mkdir: async (dir) => {
      await mkdir(dir, { recursive: true });
    },
    sha256: (bytes) => createHash("sha256").update(bytes).digest("hex"),
    dir: resolveAnatomyDir(process.env.ANATOMY_DATA_DIR, root),
  });
  process.exit(code);
}
