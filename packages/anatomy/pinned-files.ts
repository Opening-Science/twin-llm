import { BRAIN_ATLAS_IDS, BRAINS, type BrainEntry } from "./brain";
import { DEMO_BODIES, DEMO_BODY_IDS, type DemoBodyEntry } from "./demo-bodies";
import {
  EFFECT_IDS,
  EFFECTS,
  EFFECTS_RELEASE_HOSTS,
  EFFECTS_RELEASE_TAG,
  type EffectEntry,
} from "./effects";
import { FITTED_ATLASES } from "./fitted-atlases";
import { ATLAS_IDS, ATLASES, type AtlasEntry } from "./manifest";
import { NERVE_ATLAS_IDS, NERVES, NERVES_RELEASE_TAG, type NerveEntry } from "./nerves";
import {
  RIGGED_ATTRIBUTION,
  RIGGED_BODIES,
  RIGGED_RELEASE_HOSTS,
  RIGGED_RELEASE_TAG,
  type RiggedBodyEntry,
} from "./rigged-bodies";
import {
  S0859_ATTRIBUTION,
  S0859_LICENCE_URL,
  S0859_NAME,
  S0859_PIN,
  S0859_URL,
  RIBCAGE_RELEASE_TAG,
  SKELETON_MAX_BYTES,
} from "./skeletons";

/**
 * Every anatomy file the app reads, pinned by size and SHA-256: one list for
 * `bun run anatomy:fetch` and for the manifest a standalone build writes for
 * the Mac app (docs/mac-app.md, "Anatomy files"). Pure.
 */
export type PinnedFile = Readonly<{
  /** Unique across the list: what a delivery setting names. */
  id: string;
  name: string;
  /** Null while the file is not published anywhere: it is made or copied here. */
  url: string | null;
  /** Relative to the anatomy dir; may hold a folder. */
  fileName: string;
  /** The exact size, or with `sizeIsCap` the most that is read. */
  bytes: number;
  sizeIsCap?: boolean;
  sha256: string;
  attribution: string;
  licenceUrl: string | null;
  /** Hosts a redirect may lead to; none means a redirect is an error. */
  redirectHosts?: readonly string[];
  /** Added to a failed download, e.g. how to get the file another way. */
  fallback?: string;
}>;

export const atlasPin = (entry: AtlasEntry): PinnedFile => ({
  id: entry.id,
  name: entry.name,
  url: entry.url,
  fileName: entry.fileName,
  bytes: entry.bytes,
  sha256: entry.sha256,
  attribution: entry.attribution,
  licenceUrl: entry.licenceUrl,
});

export const demoBodyPin = (entry: DemoBodyEntry): PinnedFile => ({
  id: entry.id,
  name: entry.name,
  url: entry.url,
  fileName: entry.fileName,
  bytes: entry.bytes,
  sha256: entry.sha256,
  attribution: entry.attribution,
  licenceUrl: null,
});

const RIGGED_FALLBACK = `It comes from release ${RIGGED_RELEASE_TAG}; bun run anatomy:bake-rigged bakes it locally instead (needs uv).`;

export const riggedPin = (entry: RiggedBodyEntry): PinnedFile => ({
  id: `${entry.id}.rigged`,
  name: entry.name,
  url: entry.url,
  fileName: entry.fileName,
  bytes: entry.bytes,
  sha256: entry.sha256,
  attribution: RIGGED_ATTRIBUTION,
  licenceUrl: null,
  redirectHosts: RIGGED_RELEASE_HOSTS,
  fallback: RIGGED_FALLBACK,
});

export const effectPin = (entry: EffectEntry): PinnedFile => ({
  id: entry.id,
  name: entry.name,
  url: entry.url,
  fileName: entry.fileName,
  bytes: entry.bytes,
  sha256: entry.sha256,
  attribution: entry.attribution,
  licenceUrl: entry.licenceUrl,
  redirectHosts: EFFECTS_RELEASE_HOSTS,
  fallback: `It comes from release ${EFFECTS_RELEASE_TAG}.`,
});

export const skeletonPin = (
  pin: Readonly<{ fileName: string; sha256: string; url: string | null }> = {
    ...S0859_PIN,
    url: S0859_URL,
  },
): PinnedFile => ({
  id: "s0859",
  name: S0859_NAME,
  url: pin.url,
  fileName: pin.fileName,
  bytes: SKELETON_MAX_BYTES,
  sizeIsCap: true,
  sha256: pin.sha256,
  attribution: S0859_ATTRIBUTION,
  licenceUrl: S0859_LICENCE_URL,
  redirectHosts: RIGGED_RELEASE_HOSTS,
  fallback: pin.url
    ? `It comes from release ${RIBCAGE_RELEASE_TAG}.`
    : "It is not published yet: copy the pinned open-anatomy build into the anatomy dir by hand.",
});

/** Made here by Blender, never downloaded (packages/anatomy/fitted-atlases.ts). */
const fittedPins = (): readonly PinnedFile[] =>
  DEMO_BODY_IDS.flatMap((bodyId) =>
    ATLAS_IDS.map((atlasId) => {
      const fitted = FITTED_ATLASES[bodyId][atlasId];
      const atlas = ATLASES[atlasId];
      return {
        id: `${bodyId}.${atlasId}.fitted`,
        name: `${atlas.name}, fitted to ${DEMO_BODIES[bodyId].name}`,
        url: null,
        fileName: `fitted/${fitted.fileName}`,
        bytes: fitted.bytes,
        sha256: fitted.sha256,
        attribution: atlas.attribution,
        licenceUrl: atlas.licenceUrl,
      };
    }),
  );

/** Made from Z-Anatomy by `fit_nerves.py`; downloaded from their own release (packages/anatomy/nerves.ts). */
export const nervePin = (entry: NerveEntry): PinnedFile => ({
  id: `nerves.${entry.atlasId}`,
  name: entry.name,
  url: entry.url,
  fileName: entry.fileName,
  bytes: entry.bytes,
  sha256: entry.sha256,
  attribution: entry.attribution,
  licenceUrl: entry.licenceUrl,
  redirectHosts: RIGGED_RELEASE_HOSTS,
  fallback: entry.url
    ? `It comes from release ${NERVES_RELEASE_TAG}.`
    : "It is not published yet: build it with scripts/blender/fit_nerves.py (docs/anatomy.md).",
});

const nervePins = (): readonly PinnedFile[] =>
  NERVE_ATLAS_IDS.map((atlasId) => nervePin(NERVES[atlasId]));

/** The HRA's own brain regions, unchanged, from its fixed address (packages/anatomy/brain.ts). */
export const brainPin = (entry: BrainEntry): PinnedFile => ({
  id: `brain.${entry.atlasId}`,
  name: entry.name,
  url: entry.url,
  fileName: entry.fileName,
  bytes: entry.bytes,
  sha256: entry.sha256,
  attribution: entry.attribution,
  licenceUrl: entry.licenceUrl,
});

/** Every pinned anatomy file, in a fixed order. */
export const allPinnedFiles = (): readonly PinnedFile[] => [
  ...ATLAS_IDS.map((id) => atlasPin(ATLASES[id])),
  ...DEMO_BODY_IDS.map((id) => demoBodyPin(DEMO_BODIES[id])),
  ...DEMO_BODY_IDS.map((id) => riggedPin(RIGGED_BODIES[id])),
  ...EFFECT_IDS.map((id) => effectPin(EFFECTS[id])),
  skeletonPin(),
  ...fittedPins(),
  ...nervePins(),
  ...BRAIN_ATLAS_IDS.map((id) => brainPin(BRAINS[id])),
];
