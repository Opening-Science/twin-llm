/** Every sentence the scan viewer shows, in one place for review and claims lint. */

/** The page title when the scan names none of its own (its manifest's `title`). */
export const SCAN_TITLE = "Scans";
export const SCAN_INTRO =
  "An example scan from open data, with the organs outlined and measured. It is another person's scan, so its sizes are kept apart from your own numbers.";

/** On Body's Slices, when no installed scan holds the organ picked on the body ("Lungs"). */
export const organNotOnScan = (organ: string): string =>
  `${organ}: not outlined on this scan. Pick an organ from the list.`;

/** The chip in the page's top corner, where the person picker will go (redesign step 3). */
export const EXAMPLE_CHIP = "Example scan";
export const EXAMPLE_CHIP_SOURCE = "open data";
/** The source half of the chip with the scan's licence, so the credit shows without the fold. */
export const exampleChipSource = (licence: string | null): string =>
  licence === null ? EXAMPLE_CHIP_SOURCE : `${EXAMPLE_CHIP_SOURCE}, ${licence}`;

/**
 * The row of organ links under the scan (the drawing's "Open in your twin"). The scan is
 * another person's, so the links open the demo body, never the viewer's own.
 */
export const ORGAN_LINKS_LABEL = "Show on the demo body";
/**
 * The row under it, only on the scan the 3D view was built from: each link opens
 * that view, a model made from this scan's outlines, turned to the organ.
 */
export const SCAN_IN_3D_LABEL = "This scan in 3D";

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

/** While the person's "CT scans" switch is off. */
export const SCANS_OFF_HEADING = "CT scans are off";
export const SCANS_OFF_BODY =
  "No scan is read or shown while they are off. The scans stay on this machine.";
export const SCANS_OFF_LINK = "Turn them on in Settings";
export const SCAN_FILES_OFF = "CT scans are switched off in Settings.";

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
/** "Example 2", or "Example 2, heart only" when one organ alone is measured in it. */
export const scanLabel = (n: number, only: string | null = null): string =>
  only === null ? `Example ${n}` : `Example ${n}, ${only.toLowerCase()} only`;
export const OUTLINES_MISSING = "The outlines could not be loaded, so none are shown.";

export const PLANE_LABELS = { axial: "From above", coronal: "From the front" } as const;
export const PLANE_GROUP_LABEL = "Direction";
export const SLICE_LABEL = "Slice";
export const sliceStatus = (index: number, count: number, mm: number): string =>
  `${index + 1} of ${count}, ${Math.round(mm)} mm from the first`;
/** "Slice 21 of 40", beside the slider. */
export const sliceCount = (index: number, count: number): string =>
  `Slice ${index + 1} of ${count}`;
/** "100 mm from the first", quieter, after the slice count. */
export const sliceDistance = (mm: number): string =>
  `${Math.round(mm)} mm from the first`;
export const OUTLINES_ROW = "Outlines";
export const SIDE_RIGHT = "Right";
export const SIDE_LEFT = "Left";
export const SIDE_NOTE =
  "The person's right is on the left of the picture, as in clinical viewers.";

export const VOLUMES_HEADING = "Organs on this scan";
export const NOT_IN_SCAN = "Not in this scan";
export const cutOff = (faces: readonly string[]): string =>
  faces.length === 0
    ? "Cut off by the edge of the scan"
    : `Cut off by the edge of the scan (${faces.join(", ")})`;
export const VOLUMES_NOTE =
  "Measured from the full-resolution outlines. An organ cut off by the edge of the scan is not measured.";
export const OUTLINE_FROM_DATASET = "Outline from the dataset";
/** A whole, measured organ that reaches past the first or last slice shown. */
export const PARTLY_SHOWN =
  "Only partly in these pictures; the size is for the whole organ";
export const outlineFromModel = (name: string): string =>
  `Outline drawn by a model (${name}), not checked by a person`;

export const outlinesMadeBy = (sources: ReadonlySet<"dataset" | "model">): string =>
  sources.has("model") && sources.has("dataset")
    ? "Some outlines come from the dataset and some were drawn by a model; each organ says which."
    : sources.has("model")
      ? "The outlines were drawn by a model and have not been checked by a person."
      : "The outlines come with the dataset, drawn by its authors.";

export const SOURCE_HEADING = "Source";

// --- View, the panel's second face (as on Body) ------------------------------

export const VIEW_BUTTON = "View";
export const VIEW_TITLE = "View";
export const VIEW_BACK = "Back to the organs";
export const VIEW_ESCAPE_KEY = "Esc";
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
