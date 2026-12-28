import { normaliseGroup } from "./hra-groups";
import { type AtlasId } from "./manifest";

/**
 * A skeleton layer for HRA female (`hra-f`), whose own skeleton has no ribs
 * (docs/anatomy.md, "Female skeleton").
 *
 * The source is open-anatomy's s0859 build: meshes made from case s0859 of the
 * TotalSegmentator dataset v2.0.1, small subset (CC BY 4.0). It is a torso
 * CT, so it holds thoracic vertebrae 2 to 12, lumbar vertebrae, sacrum, hip
 * bones, ribs 2 to 12, sternum and costal cartilages; no skull, cervical
 * spine, first ribs, shoulder girdle, arms, hands or femurs.
 *
 * The pin is the build shown: one line, its file name in the anatomy dir and
 * its SHA-256. The viewer loads that file and places its ribcage in HRA
 * female's frame itself (`S0859_IN_HRA_FEMALE`), so no Blender is needed.
 * Only "Fit atlas to body" takes a copy made by `bun run
 * blender:fit-skeleton`: the bones in the rigged female demo body's frame, in
 * the anatomy dir's `fitted/`, named after the pin, never committed.
 */
// prettier-ignore
export const S0859_PIN = { fileName: "s0859.reference.glb", sha256: "a3722c56d12a7f15a34b481716549e8e5ed66b6d06f64cb27e719149f4f327c9" } as const; // open-anatomy round fh

/**
 * The scan the pinned build was made from, in the words a Scans page manifest
 * uses for it (`source.dataset`, `source.subject`). A scan with both is that
 * scan, so only there may the page call the CT reference view this scan in 3D.
 * It changes with the pin when a build of another case takes its place.
 */
export const CT_REFERENCE_SOURCE = {
  dataset: "TotalSegmentator small subset v2.0.1 (Zenodo 10047263)",
  subject: "s0859",
} as const;

/**
 * The release of this repository that carries the s0859 build, CC BY 4.0, on
 * its own: never in the same release as the CC BY-SA nerves (#1067).
 */
export const RIBCAGE_RELEASE_TAG = "anatomy-ribcage-v1";

/** The download; GitHub answers with a redirect to its asset host. */
export const S0859_URL: string | null =
  `https://github.com/Opening-Science/twin-llm/releases/download/${RIBCAGE_RELEASE_TAG}/${S0859_PIN.fileName}`;

/** Fetching reads at most this many bytes of the build; the pin is its SHA-256. */
export const SKELETON_MAX_BYTES = 64_000_000;

export const S0859_NAME = "open-anatomy s0859 skeleton (TotalSegmentator)";

/** The licence condition, verbatim from the build's open-anatomy manifest. */
export const S0859_ATTRIBUTION =
  "Derived from case s0859 of the Small subset of TotalSegmentator Dataset, v2.0.1 (102 subjects) by Jakob Wasserthal, doi:10.5281/zenodo.10047263, licensed CC-BY-4.0";

export const S0859_LICENCE_URL = "https://creativecommons.org/licenses/by/4.0/";

/** The atlas this skeleton goes with; no other atlas gets it. */
export const SKELETON_ATLAS: AtlasId = "hra-f";

/** The frame a placed copy is served in: the rigged female body's, for "Fit atlas to body". */
export const SKELETON_FRAMES = ["anny-adult-f"] as const;

export type SkeletonFrame = (typeof SKELETON_FRAMES)[number];

export const isSkeletonFrame = (value: unknown): value is SkeletonFrame =>
  typeof value === "string" && (SKELETON_FRAMES as readonly string[]).includes(value);

/** Changes exactly when the pinned build changes. */
export const skeletonVersion = (): string => S0859_PIN.sha256.slice(0, 16);

/**
 * The copy's file name inside the anatomy dir's `fitted/`. The fit also writes
 * the bones in HRA female's own frame (`hra-f`), to measure against; the
 * viewer never loads that one.
 */
export const skeletonFileName = (frame: SkeletonFrame | "hra-f"): string =>
  frame === "hra-f"
    ? `s0859-${skeletonVersion()}.hra-f.glb`
    : `${frame}.s0859-${skeletonVersion()}.fitted.glb`;

/** The fit's report, beside the copies. */
export const skeletonReportName = (): string => `s0859-${skeletonVersion()}.report.json`;

/** Same-origin URL the viewer loads the copy from. */
export const skeletonApiUrl = (frame: SkeletonFrame): string =>
  `/api/anatomy/skeleton/${frame}?v=${skeletonVersion()}`;

/**
 * Where the ribcage sits in HRA female's frame, in the files' own axes (+Y up,
 * +X her left, +Z front, metres). The method is `fit_skeleton.py`'s: one scale
 * and one shift, least squares over the bounding-box centres of T2 to T12 and
 * the sternum against the same bones of HRA female, then the ribcage alone
 * ×1.2 left to right about the spine's midline (chosen 16 Dec 2026, "for
 * now"). No rotation. `ribcage-placement.test.ts` works the numbers out again from
 * the two pinned files, in CI too; they hold for this build only.
 */
export const S0859_IN_HRA_FEMALE = {
  measuredOn: "a3722c56d12a7f15a34b481716549e8e5ed66b6d06f64cb27e719149f4f327c9",
  scale: 0.853504062,
  shift: [-0.0062234, 0.3090753, -0.0896901],
  lateralFactor: 1.2,
  midlineX: -0.0072734,
} as const;

/** The same placement as one scale and one position per axis, for a ribcage bone. */
export const ribcagePlacement = (): Readonly<{
  scale: readonly [number, number, number];
  position: readonly [number, number, number];
}> => {
  const { scale, shift, lateralFactor, midlineX } = S0859_IN_HRA_FEMALE;
  return {
    scale: [scale * lateralFactor, scale, scale],
    position: [midlineX + (shift[0] - midlineX) * lateralFactor, shift[1], shift[2]],
  };
};

/**
 * Which of s0859's bones are drawn, and which HRA female groups they stand in
 * for. The ribcage only: ribs, costal cartilages and the sternum, which the
 * cartilages were built to meet. HRA's sternum and manubrium give way to it.
 * HRA keeps its own spine and pelvis: its pelvis holds its femoral heads, and
 * its spine runs from the skull down, where s0859 starts at T2.
 */
export const SKELETON_DRAWN_GROUPS: ReadonlySet<string> = new Set([
  "ribs",
  "costalcartilages",
  "sternum",
]);

export const HRA_GROUPS_REPLACED: ReadonlySet<string> = new Set(["sternum", "manubrium"]);

/**
 * The group key (HRA style, so `normaliseGroup` and `groupLabel` read it)
 * of one s0859 node, from its extras: `name` is the anatomical label,
 * `system` open-anatomy's. Null for anything that is not a bone (s0859's
 * own organs are never drawn: HRA female's stay).
 */
export const skeletonGroupKey = (
  extras: Readonly<Record<string, unknown>>,
): string | null => {
  if (extras.system !== "skeletal" || typeof extras.name !== "string") return null;
  const label = extras.name.toLowerCase();
  if (/\brib$/.test(label)) return "Ribs";
  if (label === "set of costal cartilages") return "CostalCartilages";
  if (label === "sternum") return "Sternum";
  if (/\bvertebra$/.test(label)) return "Vertebrae";
  if (label === "sacrum" || /\bhip bone$/.test(label)) return "Pelvis";
  return null;
};

/** Whether this s0859 node is drawn: a bone of the ribcage. */
export const skeletonNodeDrawn = (extras: Readonly<Record<string, unknown>>): boolean => {
  const key = skeletonGroupKey(extras);
  return key !== null && SKELETON_DRAWN_GROUPS.has(normaliseGroup(key));
};
