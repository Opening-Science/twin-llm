/** Every sentence the scan viewer shows, in one place for review and claims lint. */

export const SCAN_TITLE = "Scans";
export const SCAN_INTRO = "An open-data scan with the organs outlined and measured.";

/** Steps in mm, one per shown plane: "about every 6 mm" or "about every 5 to 6 mm". */
export const preparedNote = (steps: readonly number[]): string => {
  const rounded = [...new Set(steps.map((mm) => Math.round(mm)))].sort((a, b) => a - b);
  const every =
    rounded.length === 0
      ? "a few millimetres apart"
      : rounded.length === 1
        ? `about every ${rounded[0]} mm`
        : `about every ${rounded[0]} to ${rounded.at(-1)} mm`;
  return `These are prepared pictures at one fixed grey range, ${every}, not the original scan. Organ sizes come from the full-resolution outlines.`;
};

export const RESEARCH_ONLY = "For research and teaching only, not for clinical use.";

export const NO_SCAN_HEADING = "No scan is installed";
export const NO_SCAN_BODY =
  "Prepared open-data scans go in data/scans, or the folder set by SCAN_VIEWER_DIR, one folder per scan with its manifest.json.";

export const brokenScan = (reason: string): string =>
  `This scan's description could not be read (${reason}), so it is not shown.`;

export const SCAN_FILE_NOT_FOUND = "This file is not part of an installed scan.";
export const SCAN_FILE_MISMATCH =
  "This file does not match its checksum, so it is not shown.";

export const SLICE_MISMATCH =
  "This slice does not match its checksum, so it is not shown. The other slices still work.";
export const SLICE_MISSING =
  "This slice could not be loaded. The other slices still work.";
export const OUTLINES_MISMATCH =
  "The outlines file does not match its checksum, so no outlines are shown. The organ sizes below still come from the scan's description.";
export const OUTLINES_LOADING = "Loading the outlines…";
export const SCAN_GROUP_LABEL = "Scan";
export const scanLabel = (n: number): string => `Scan ${n}`;
export const OUTLINES_MISSING = "The outlines could not be loaded, so none are shown.";

export const PLANE_LABELS = { axial: "From above", coronal: "From the front" } as const;
export const PLANE_GROUP_LABEL = "Direction";
export const SLICE_LABEL = "Slice";
export const sliceStatus = (index: number, count: number, mm: number): string =>
  `${index + 1} of ${count}, ${Math.round(mm)} mm from the first`;
export const SHOW_OUTLINES = "Show outlines";
export const HIDE_OUTLINES = "Hide outlines";
export const SIDE_RIGHT = "Right";
export const SIDE_LEFT = "Left";
export const SIDE_NOTE =
  "The person's right is on the left of the picture, as in clinical viewers.";

export const VOLUMES_HEADING = "Organ sizes";
export const NOT_IN_SCAN = "Not in this scan";
export const cutOff = (faces: readonly string[]): string =>
  faces.length === 0
    ? "Cut off by the edge of the scan"
    : `Cut off by the edge of the scan (${faces.join(", ")})`;
export const VOLUMES_NOTE =
  "Measured from the full-resolution outlines. An organ cut off by the edge of the scan is not measured.";
export const OUTLINE_FROM_DATASET = "Outline from the dataset";
export const outlineFromModel = (name: string): string =>
  `Outline drawn by a model (${name}), not checked by a person`;

export const outlinesMadeBy = (sources: ReadonlySet<"dataset" | "model">): string =>
  sources.has("model") && sources.has("dataset")
    ? "Some outlines come from the dataset and some were drawn by a model; each organ says which."
    : sources.has("model")
      ? "The outlines were drawn by a model and have not been checked by a person."
      : "The outlines come with the dataset, drawn by its authors.";

export const SOURCE_HEADING = "Source";
export const DEFAULT_CREDIT =
  "Scan: TotalSegmentator dataset, Wasserthal and others, CC BY 4.0.";
export const credit = (attribution: string, licence: string): string =>
  attribution.includes(licence)
    ? `Scan: ${attribution}.`
    : `Scan: ${attribution}, ${licence}.`;

// --- The screen's medical imaging mode --------------------------------------

export const MODE_LIKELY = "This screen may have a medical imaging mode";
export const MODE_MAYBE = "If your screen has a medical imaging mode";
export const MODE_SHOW_STEPS = "Show me how";
export const MODE_HIDE_STEPS = "Hide the steps";
export const MODE_OPEN_SETTINGS = "Open Display settings";
export const MODE_STEPS = [
  "Open Control Centre, then Display",
  "Click the arrow beside the preset",
  "Choose Medical Imaging (DICOM-350 nits)",
] as const;
export const MODE_STEPS_SETTINGS = [
  "Apple menu, then System Settings",
  "Displays, then Preset",
  "Choose Medical Imaging (DICOM-350 nits)",
] as const;
export const MODE_NOT_LISTED =
  "If Medical Imaging is not in the list, this screen does not have it.";
export const MODE_OPENED =
  "Display settings is open. Under Preset, choose Medical Imaging (DICOM-350 nits).";
export const MODE_NOT_OPENED =
  "Display settings did not open. You can get there yourself:";
export const MODE_CANNOT_SEE =
  "TwinLLM cannot see or change the preset, so it cannot tell whether the mode is on.";
export const MODE_APPLE_NOTE =
  "Apple describes this mode for research, teaching and review, not for clinical use.";
export const MODE_SWITCH_BACK =
  "When you leave the scan, switch the preset back to your usual one.";
