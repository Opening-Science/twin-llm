import { type SkeletonProblem } from "@/packages/anatomy/open-skeleton";
import { type AtlasId } from "@/packages/anatomy/manifest";
import { depthPosition, type LayerId } from "@/packages/anatomy/layers";
import { type OrganSystem } from "@/packages/anatomy/systems";

import { type AtlasAnchor } from "@/packages/anatomy/fit";

import {
  DEMO_FIT_NOTE,
  DEMO_FIT_NOTE_UNPOSED,
  DEMO_FITTED_NOTE,
  DEMO_TYPICAL_NOTE,
} from "./demo-copy";

/**
 * Every user-facing string for the anatomy layers, in one place so lint:claims
 * checks them. The fit is simple and the copy says exactly how simple.
 */
/** API response, read by developers, so it may name the install command. */
export const ANATOMY_NOT_INSTALLED_API =
  "Anatomy atlas not installed. Run bun run anatomy:fetch.";

export const EFFECT_NOT_INSTALLED_API =
  "Anatomy effect not installed. Run bun run anatomy:fetch.";

/** The install step is in docs/anatomy.md; the page itself never names a command. */
export const ANATOMY_NOT_INSTALLED = "Reference anatomy is not available here.";
export const ANATOMY_LOAD_ERROR = "Could not load the reference anatomy.";
export const ANATOMY_RETRY = "Try again";
export const ANATOMY_FIT_FAILED = "Reference anatomy could not be fitted to this scan.";
export const ANATOMY_TYPICAL_NOTE =
  "Body shape is measured. Organ positions and limb pose are typical, not measured.";
export const ANATOMY_DONOR_NOTE =
  "The atlas follows the body's sex when it is known. A scan's sex is not, so choose its atlas here.";
/** The atlas donor and the body differ; the viewer never shows that silently. */
export const MALE_ATLAS_ON_FEMALE =
  "Male reference anatomy shown on a female body. Choose HRA · female donor for female anatomy.";
export const NO_FEMALE_ATLAS =
  "Male reference anatomy shown: the female atlas is not available here.";
export const FEMALE_ATLAS_ON_MALE = "Female reference anatomy shown on a male body.";
export const ANATOMY_CHANGES_NOTE =
  "Merged, simplified and shaded by the Open Science Foundation's open-twin-xr; positioned by TwinLLM.";
/** The credit's note while the Blender-fitted atlas shows. */
export const ANATOMY_FITTED_CHANGES_NOTE =
  "Merged, simplified and shaded by the Open Science Foundation's open-twin-xr; refitted limb by limb to this body in Blender by TwinLLM, bone lengths kept.";
export const ANATOMY_NOT_IN_ATLAS = "Not in this atlas.";

/** The Anatomy panel's opt-in, shown only where a fitted atlas is made here. */
export const FIT_ATLAS_TOGGLE = "Fit atlas to body";
/** API response, read by developers, so it may name the commands. */
export const FITTED_NOT_INSTALLED_API =
  "Fitted atlas not made here. Run bun run blender:fit-atlas, then bun run anatomy:quantise-fitted.";
/** API response, read by developers, so it may name the variable. */
export const SKELETON_NOT_CONFIGURED_API =
  "No open-anatomy skeleton here. Set ANATOMY_SKELETON_GLB to a skeleton GLB.";

export const SKELETON_NOT_PINNED_API =
  "The open-anatomy skeleton is missing or does not match ANATOMY_SKELETON_SHA256.";

/** API response for a configured skeleton that is not served, by the status's problem. */
export const SKELETON_PROBLEM_API: Readonly<Record<SkeletonProblem, string>> = {
  "pin-missing":
    "ANATOMY_SKELETON_GLB is set without ANATOMY_SKELETON_SHA256 (sha256sum of the .glb).",
  file: SKELETON_NOT_PINNED_API,
  "atlas-missing": "No atlas.json beside the open-anatomy skeleton, so it is not served.",
  "atlas-invalid": "The atlas.json beside the open-anatomy skeleton cannot be read.",
};

/** Why a configured CT skeleton is not shown; the atlas's own bones stay. */
export const SKELETON_PROBLEM_TEXT: Readonly<Record<SkeletonProblem, string>> = {
  "pin-missing":
    "The CT skeleton is not shown: ANATOMY_SKELETON_SHA256 is not set, so its file cannot be checked.",
  file: "The CT skeleton is not shown: its file is missing or is not the pinned build.",
  "atlas-missing":
    "The CT skeleton is not shown: atlas.json is missing beside it, so what it leaves out and its credit are unknown.",
  "atlas-invalid": "The CT skeleton is not shown: its atlas.json could not be read.",
};

export const SKELETON_HEADING = "Skeleton";
export const skeletonSourceLabel = (caseId: string | null): string =>
  caseId ? `CT skeleton · open-anatomy ${caseId}` : "CT skeleton · open-anatomy";
export const SKELETON_ISOLATE = "Only the skeleton";
export const SKELETON_EXPLODE = "Spread bones";
export const skeletonExplodeText = (amount: number): string =>
  amount <= 0 ? "Together" : `${Math.round(amount * 100)}% apart`;
export const SKELETON_LOADING = "Loading the CT skeleton…";
export const SKELETON_LOAD_ERROR = "Could not load the CT skeleton.";
export const SKELETON_FIT_FAILED = "The CT skeleton could not be placed in this body.";
/** Says how the bones are placed, and that they are not this body's, in one short sentence. */
export const skeletonFitNote = (anchor: "hips" | "bbox" | "atlas"): string =>
  anchor === "atlas"
    ? "Trunk bones from one public CT case, scaled to the atlas's trunk; the rest is the atlas's. Not this body's skeleton."
    : anchor === "hips"
      ? "Bones from one public CT case, set at this body's hips by estimate, not this body's skeleton."
      : "Bones from one public CT case, set in this body by estimate, not this body's skeleton.";
/** What the build left out, from atlas.json; the atlas draws its own where it has them. */
export const skeletonLeftOutNote = (summary: string): string | null =>
  summary.length > 0 ? `Left out: ${summary}.` : null;
export const SKELETON_MODELLED_NOTE =
  "Parts marked modelled were built, not segmented from the CT.";
export const SKELETON_CREDIT_FALLBACK =
  "Skeleton built by open-anatomy from a public CT case of the TotalSegmentator dataset (Wasserthal et al.), CC BY 4.0.";

export const HIGHLIGHT_LABEL = "Highlight";
export const HIGHLIGHT_NONE = "None";
export const HIGHLIGHT_SYSTEMS = "Body systems";
export const HIGHLIGHT_GROUPS = "Organs";
/** Shown only when the highlight lights parts and a toggle hides every one of them. */
export const HIGHLIGHT_HIDDEN = "Highlighted parts are hidden by a toggle.";
export const HIGHLIGHT_SYSTEMS_ONLY =
  "This atlas is one mesh per system, so only whole systems can be highlighted.";

export const anatomyLoading = (percent: number | null): string =>
  percent === null
    ? "Loading reference anatomy…"
    : `Loading reference anatomy… ${Math.round(percent)}%`;

/** What the layers sit inside: a BodyLoop scan, or the synthetic demo body. */
export type AnatomyEnvelope = "scan" | "demo";

export const anatomyTypicalNote = (envelope: AnatomyEnvelope = "scan"): string =>
  envelope === "demo" ? DEMO_TYPICAL_NOTE : ANATOMY_TYPICAL_NOTE;

/** `posed`: the demo body stands in the atlas's stance (a rigged body); scans ignore it. */
export const anatomyFitNote = (
  anchor: AtlasAnchor,
  envelope: AnatomyEnvelope = "scan",
  posed = false,
): string =>
  anchor === "body"
    ? DEMO_FITTED_NOTE
    : envelope === "demo"
      ? posed
        ? DEMO_FIT_NOTE
        : DEMO_FIT_NOTE_UNPOSED
      : anchor === "hips"
        ? "Reference anatomy from a donor atlas, scaled to this scan's height and aligned at the hips. Not the scanned person's anatomy."
        : "Reference anatomy from a donor atlas, scaled to this scan's height and centred on the scan outline. Not the scanned person's anatomy.";

export const LAYER_LABEL: Readonly<Record<LayerId, string>> = {
  scan: "Body",
  muscle: "Muscle",
  skeleton: "Skeleton",
  organs: "Organs",
};

export const SYSTEM_LABEL: Readonly<Record<OrganSystem, string>> = {
  musculoskeletal: "Musculoskeletal",
  cardiovascular: "Cardiovascular",
  respiratory: "Respiratory",
  nervous: "Nervous",
  digestive: "Digestive",
  metabolic: "Metabolic",
  endocrine: "Endocrine",
  reproductive: "Reproductive",
  integumentary: "Integumentary",
  unassigned: "Unassigned",
};

export const ATLAS_OPTION_LABEL: Readonly<Record<AtlasId, string>> = {
  bodyparts3d: "BodyParts3D · male donor · 10 MB",
  "hra-f": "HRA · female donor · 15 MB",
  "hra-m": "HRA · male donor · 8.5 MB",
};

/** Static coverage notes; layers with no meshes also get ANATOMY_NOT_IN_ATLAS at runtime. */
export const ATLAS_COVERAGE_NOTE: Readonly<Record<AtlasId, string | null>> = {
  bodyparts3d: null,
  "hra-f":
    "Almost no muscle in this atlas. Partial skeleton: no skull, ribs, arms or hands.",
  "hra-m":
    "Almost no muscle in this atlas. Partial skeleton: no skull, ribs, arms or hands.",
};

/** The slider's aria-valuetext: "Skeleton" or "Between muscle and skeleton". */
export const depthValueText = (depth: number): string => {
  const position = depthPosition(depth);
  if ("exact" in position) return LAYER_LABEL[position.exact];
  const [lower, upper] = position.between;
  return `Between ${LAYER_LABEL[lower].toLowerCase()} and ${LAYER_LABEL[upper].toLowerCase()}`;
};

/** The one line the compact panel shows before "More about this atlas" (#985). */
export const ANATOMY_SHORT_NOTE =
  "Reference anatomy from a donor atlas, scaled to this body. Not this body's own anatomy.";
export const ANATOMY_MORE = "More about this atlas";
