import { ATLASES, type AtlasId } from "./manifest";

/**
 * The brain's named regions for the HRA atlases, whose own brain is one mesh.
 *
 * Each file is the Human Reference Atlas's Allen brain, version 1.4, exactly
 * as humanatlas.io publishes it: 283 meshes (141 regions on each side and the
 * optic chiasm), plain glTF, in the same frame as the brain inside that atlas,
 * so it needs no fitting. BodyParts3D has no such file. It is CC BY 4.0, is
 * downloaded by `bun run anatomy:fetch` and is never committed; the app serves
 * it from its own route. Installed means present in the anatomy data dir at
 * exactly the pinned size; without it a page keeps the atlas's one-piece brain.
 *
 * Take no side and no name straight from a node name: `_L` and `_R` are
 * swapped against the body, and five regions are misnamed (docs/anatomy.md,
 * "Brain regions").
 */
export const BRAIN_ATLAS_IDS = ["hra-f", "hra-m"] as const satisfies readonly AtlasId[];

export type BrainAtlasId = (typeof BRAIN_ATLAS_IDS)[number];

export type BrainEntry = Readonly<{
  atlasId: BrainAtlasId;
  name: string;
  /** Relative to the anatomy data folder. */
  fileName: string;
  /** Null leaves the file out of a plain fetch. */
  url: string | null;
  bytes: number;
  sha256: string;
  triangles: number;
  licenceUrl: string;
  attribution: string;
}>;

/** The version is part of the address, so a new release never replaces these bytes. */
export const BRAIN_VERSION = "v1.4";

const REF_ORGAN_URL = "https://cdn.humanatlas.io/digital-objects/ref-organ";

/** Shown wherever the regions show. */
export const BRAIN_ATTRIBUTION =
  "Brain regions from the HuBMAP Human Reference Atlas (HRA), humanatlas.io, Allen brain v1.4, CC BY 4.0.";

export const BRAINS: Readonly<Record<BrainAtlasId, BrainEntry>> = Object.freeze({
  "hra-f": {
    atlasId: "hra-f",
    name: "Brain regions for HRA female (HuBMAP HRA)",
    fileName: "brain/3d-allen-f-brain.glb",
    url: `${REF_ORGAN_URL}/brain-female/${BRAIN_VERSION}/assets/3d-allen-f-brain.glb`,
    bytes: 11_983_380,
    sha256: "f20d87a347f8d5c6467439cba7db18f19307d29b2c3e0c2b6ddb7e9d49e1c1fc",
    triangles: 656_268,
    licenceUrl: ATLASES["hra-f"].licenceUrl,
    attribution: BRAIN_ATTRIBUTION,
  },
  "hra-m": {
    atlasId: "hra-m",
    name: "Brain regions for HRA male (HuBMAP HRA)",
    fileName: "brain/3d-allen-m-brain.glb",
    url: `${REF_ORGAN_URL}/brain-male/${BRAIN_VERSION}/assets/3d-allen-m-brain.glb`,
    bytes: 11_982_812,
    sha256: "c97d7d0b9ff0baebbdec5566fa7b08d789195ef965e0bd04cf743a8d683882db",
    triangles: 656_268,
    licenceUrl: ATLASES["hra-m"].licenceUrl,
    attribution: BRAIN_ATTRIBUTION,
  },
});

export const isBrainAtlasId = (value: unknown): value is BrainAtlasId =>
  typeof value === "string" && (BRAIN_ATLAS_IDS as readonly string[]).includes(value);

export const brainVersion = (id: BrainAtlasId): string => BRAINS[id].sha256.slice(0, 16);

/** Same-origin URL the viewer loads; `?v=` lets the route cache it forever. */
export const brainApiUrl = (id: BrainAtlasId): string =>
  `/api/anatomy/brain/${id}?v=${brainVersion(id)}`;
