import { type AtlasId } from "./manifest";

/**
 * Peripheral nerves for the HRA atlases, which have the brain, the spinal
 * cord and the eye nerves but nothing in the trunk wall or the limbs.
 *
 * Each file is derived from Z-Anatomy's NervousSystem100.fbx (CC BY-SA 4.0,
 * based on BodyParts3D) by `scripts/blender/fit_nerves.py`: the spinal nerve
 * roots and cauda equina, the brachial plexus with the arm nerves, the
 * intercostal nerves, the lumbar and sacral plexus with the leg nerves, and
 * the vagus, fitted to that atlas with one uniform scale and a translation
 * (each arm's branches then turned rigidly at the shoulder, elbow and wrist to the ANNY demo
 * body's arm pose; scan bodies with other arm poses don't match yet),
 * and marked `provenance: modelled`. The file is CC BY-SA 4.0 like its
 * source, is served as its own download beside the CC BY 4.0 atlas, and is
 * never committed. Installed means present in the anatomy data dir at
 * exactly the pinned size; without it the viewer shows the atlas as before.
 */
export const NERVE_ATLAS_IDS = ["hra-f", "hra-m"] as const satisfies readonly AtlasId[];

export type NerveAtlasId = (typeof NERVE_ATLAS_IDS)[number];

export type NerveEntry = Readonly<{
  atlasId: NerveAtlasId;
  name: string;
  /** Relative to the anatomy data folder. */
  fileName: string;
  /** The release asset (`NERVES_RELEASE_TAG`); GitHub answers with a redirect to its asset host. */
  url: string | null;
  bytes: number;
  sha256: string;
  licenceUrl: string;
  attribution: string;
}>;

/**
 * The release of this repository that carries the nerve files. CC BY-SA 4.0,
 * so a release of their own, never bundled with the CC BY 4.0 files (#1067).
 */
export const NERVES_RELEASE_TAG = "anatomy-nerves-v1";

const NERVES_RELEASE_BASE = `https://github.com/Opening-Science/twin-llm/releases/download/${NERVES_RELEASE_TAG}`;

export const CC_BY_SA_4 = "https://creativecommons.org/licenses/by-sa/4.0/";

/** Approved wording; shown wherever the nerves show. */
export const NERVE_ATTRIBUTION =
  "Nerves from Z-Anatomy (z-anatomy.com), based on BodyParts3D © The Database Center for Life Science, CC BY-SA 4.0; fitted to this body by TwinLLM.";

/** The source the files are made from, pinned so a different upload never builds silently. */
export const NERVE_SOURCE = Object.freeze({
  fileName: "NervousSystem100.fbx",
  url: "https://github.com/LluisV/Z-Anatomy/raw/PC-Version/Resources/Models/FBX/NervousSystem100.fbx",
  bytes: 53_887_724,
  sha256: "3ea1aad64956cad27348a27b8fb50494b7cc307c6bc77bee0810ec2a67dff2b1",
});

export const NERVES: Readonly<Record<NerveAtlasId, NerveEntry>> = Object.freeze({
  "hra-f": {
    atlasId: "hra-f",
    name: "Peripheral nerves for HRA female (Z-Anatomy)",
    fileName: "nerves/z-anatomy-nerves.hra-f.glb",
    url: `${NERVES_RELEASE_BASE}/z-anatomy-nerves.hra-f.glb`,
    bytes: 2_083_020,
    sha256: "eb513800ebca2614e517ec84f4880df48191ee139e80328e3fcc39c7dd1f5598",
    licenceUrl: CC_BY_SA_4,
    attribution: NERVE_ATTRIBUTION,
  },
  "hra-m": {
    atlasId: "hra-m",
    name: "Peripheral nerves for HRA male (Z-Anatomy)",
    fileName: "nerves/z-anatomy-nerves.hra-m.glb",
    url: `${NERVES_RELEASE_BASE}/z-anatomy-nerves.hra-m.glb`,
    bytes: 2_093_604,
    sha256: "0f218621109549783b3e4556ee0b20c37cba41bc8b68123a6a44b09b0f3abbf6",
    licenceUrl: CC_BY_SA_4,
    attribution: NERVE_ATTRIBUTION,
  },
});

export const hasNerves = (id: AtlasId): id is NerveAtlasId =>
  (NERVE_ATLAS_IDS as readonly string[]).includes(id);

export const isNerveAtlasId = (value: unknown): value is NerveAtlasId =>
  typeof value === "string" && (NERVE_ATLAS_IDS as readonly string[]).includes(value);

/** The HRA group keys the nerve meshes carry (`#VHFBrachialPlexus`), normalised. */
export const NERVE_GROUPS = [
  "spinalnerves",
  "brachialplexus",
  "intercostalnerves",
  "lumbarplexus",
  "sacralplexus",
  "vagusnerve",
] as const;

export const isNerveGroup = (group: string | null): boolean =>
  group !== null && (NERVE_GROUPS as readonly string[]).includes(group);

export const nervesVersion = (id: NerveAtlasId): string => NERVES[id].sha256.slice(0, 16);

/** Same-origin URL the viewer loads; `?v=` lets the route cache it forever. */
export const nervesApiUrl = (id: NerveAtlasId): string =>
  `/api/anatomy/nerves/${id}?v=${nervesVersion(id)}`;
