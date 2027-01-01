import { ATLASES, type AtlasId } from "@/packages/anatomy/manifest";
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

/** API response, read by developers, so it may name the install command. */
export const NERVES_NOT_INSTALLED_API =
  "Peripheral nerves not installed. Run bun run anatomy:fetch.";

/** API response, read by developers, so it may name the install command. */
export const BRAIN_NOT_INSTALLED_API =
  "Brain regions not installed. Run bun run anatomy:fetch.";

/** The install step is in docs/anatomy.md; the page itself never names a command. */
export const ANATOMY_NOT_INSTALLED = "The organ models aren't installed here yet.";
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

/** API response, read by developers, so it may name the commands. */
export const SKELETON_NOT_INSTALLED_API =
  "Skeleton not made here. Put the pinned s0859 build in the anatomy dir (bun run anatomy:fetch --skeleton s0859 checks it), then run bun run blender:fit-skeleton.";
/** The credit while s0859's ribcage shows with HRA female (as in NOTICE). */
export const SKELETON_CREDIT =
  "Ribs, costal cartilages and sternum derived from case s0859 of the TotalSegmentator dataset v2.0.1 (small subset) by Jakob Wasserthal, doi:10.5281/zenodo.10047263; meshed by open-anatomy and scaled to this atlas's spine by TwinLLM.";

/** The female demo's third view (s0859, option a). */
export const CT_REFERENCE_LABEL = "CT reference";

/** Taking the twin apart (#935): the toggle, and the hint while apart. */
export const TAKE_APART = "Take apart";

/** The take-apart slider (#935): its three stops, in order. */
export const TAKE_APART_STOP_NAMES = {
  body: "Whole",
  layers: "Layers",
  pieces: "Every piece",
} as const;
/** Each layer's name, under its figure while the layers stand apart. */
export const TAKE_APART_LAYER_NAMES = {
  body: "Body",
  bones: "Bones",
  organs: "Organs",
  vessels: "Vessels",
} as const;
export const TAKE_APART_RESET = "Reset";
export const TAKE_APART_LOADING = "Loading the pieces…";
export const TAKE_APART_FAILED = "The pieces could not be loaded.";
export const takeApartCount = (count: number): string => `${count} pieces`;
export const TAKE_APART_HOVER_HINT = "Point at a piece, or tap it, to see its name.";
/** Said once on the female twin: whose bones these are. */
export const TAKE_APART_MIXED_BONES_NO_RIBCAGE =
  "Her pelvis is her own (HRA female); her ribcage could not be loaded here, so the ribs, skull, spine and limbs are BodyParts3D's, from a male donor.";
export const TAKE_APART_MIXED_BONES =
  "Her pelvis and ribcage are her own (HRA female and an open CT scan); the skull, spine and limbs are BodyParts3D's, from a male donor.";
/** The same, with a scan open: its sex is not known, so no "her". */
export const TAKE_APART_MIXED_BONES_SCAN =
  "The pelvis and organs are from a female reference atlas and the ribcage from an open CT scan; the skull, spine and limbs are BodyParts3D's, from a male donor.";
export const TAKE_APART_MIXED_BONES_SCAN_NO_RIBCAGE =
  "The pelvis and organs are from a female reference atlas; the other bones are BodyParts3D's, from a male donor.";
export const TAKE_APART_SOURCES = "Source";
/** While a scan is apart: its own surface is the Body figure; the rest is reference anatomy. */
export const TAKE_APART_SCAN_SURFACE =
  "The body is this scan's own surface. The bones, organs and vessels are reference anatomy, not this person's.";
/** A scan whose surface could not be read: the Body figure is left out, never the demo body. */
export const TAKE_APART_SCAN_SURFACE_MISSING =
  "This scan's surface could not be shown here, so the body is left out. The bones, organs and vessels are reference anatomy, not this person's.";
/** What each source gives the pieces, before its credit. */
export const takeApartSourceRole = (
  source: "hra" | "bodyparts3d" | "s0859" | "anny",
  female: boolean,
  ribcage = true,
): string =>
  ({
    hra: female ? "Organs and pelvis" : "Organs",
    bodyparts3d: female
      ? ribcage
        ? "Vessels, skull, spine and limbs"
        : "Vessels, ribs, skull, spine and limbs"
      : "Bones and vessels",
    s0859: "Ribcage",
    anny: "Body",
  })[source];
/** Said wherever BodyParts3D's vessels show. */
export const TAKE_APART_NECK_NOTE =
  "Some neck vessels are missing in the source, BodyParts3D.";
export const BACK_TO_WHOLE = "Back to whole";
export const APART_HINT = "Tap an organ to look at it on its own.";
export const APART_ORGAN_HINT =
  "Drag to turn it. Tap another organ, or go back to the whole body.";
export const CT_REFERENCE_NOTE =
  "One woman's torso CT from a public research dataset, shown in its own frame and size, not fitted to this body. It runs from the second rib to the hips: bones, heart, aorta, liver, stomach, pancreas, spleen and kidneys; no lungs, gut, brain or limbs.";
export const CT_REFERENCE_FAILED = "The CT reference could not be loaded.";
/** Said when a link asked for the CT reference where its build is not installed. */
export const CT_REFERENCE_LINK_MISSING =
  "The CT scan view isn't installed here, so this shows the atlas instead.";
export const CT_REFERENCE_HEART = "Focus the heart";
/** The credit while the CT reference shows (as in NOTICE). */
export const CT_REFERENCE_CREDIT =
  "CT reference derived from case s0859 of the TotalSegmentator dataset v2.0.1 (small subset) by Jakob Wasserthal, doi:10.5281/zenodo.10047263; meshed by open-anatomy; coloured and smoothed by TwinLLM.";
/** API response, read by developers, so it may name the command. */
export const CT_REFERENCE_NOT_INSTALLED_API =
  "CT reference not here. Put the pinned s0859 build in the anatomy dir; bun run anatomy:fetch --skeleton s0859 checks it.";
/** BodyParts3D's vessels drawn in an HRA atlas (`fullBodyVesselsOn`). */
export const VESSELS_CREDIT = `Blood vessels: ${ATLASES.bodyparts3d.attribution} Fitted to this atlas's heart, brain, trachea, spine and legs by TwinLLM.`;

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

/** HRA female's coverage while the s0859 ribcage shows with it. */
export const SKELETON_COVERAGE_NOTE =
  "Almost no muscle in this atlas. Ribs and sternum come from a second donor; no skull, shoulders, arms or hands.";

/** In place of the take-apart slider when the HRA atlas it needs is not installed. */
export const TAKE_APART_NEEDS_HRA =
  "Take apart needs the HRA atlas, which isn't installed here.";

/** The same when BodyParts3D, whose bones and vessels the pieces use, is not installed. */
export const TAKE_APART_NEEDS_BODYPARTS3D =
  "Take apart needs the BodyParts3D atlas, which isn't installed here.";

/** Added to the coverage note at 0 when the take-apart slider is offered, so
 * the full skeleton at Layers does not read as a contradiction. */
export const TAKE_APART_COVERAGE_NOTE =
  "Taken apart, the bones are a whole skeleton from BodyParts3D.";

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
