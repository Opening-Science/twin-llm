import { type IntervalPosition } from "@/packages/biomarkers/interval-position";
import { type OrganStatus } from "@/packages/biomarkers/organ-map";
import { type RangeFact } from "@/packages/biomarkers/range-choice";
import { type VitalId } from "@/packages/biomarkers/vitals";

/**
 * Every user-facing string of the Biomarkers tab, in one place so lint:claims
 * checks them. Positions are neutral: where a value sits against a published
 * range, never whether that is good or bad.
 */
export const BIOMARKERS_TAB = "Biomarkers";
export const VITALS_GROUP = "Vitals";
/** The card beside the body is always the demo person's, whoever's labs are shown. */
export const FROM_DEMO_PERSON = "From the demo person, last night";
/** Lab values a record holds that Anchor does not list (`extra-labs.ts`). */
export const OTHER_LABS_GROUP = "Other lab values";
/**
 * No range is kept here for this value. Never "no published range": others
 * publish one for most of them.
 */
export const NO_RANGE = "No range to compare with yet";
/** The range of a lab value Anchor does not list, with who published it. */
export const publishedRangeBy = (range: string, issuer: string): string =>
  `Published range ${range} · ${issuer}`;
/** It has published ranges, but which one applies needs a fact the row does not have. */
export const rangeDependsOn = (facts: readonly RangeFact[]): string =>
  `The published range depends on ${facts.join(" and ")}`;

/** A reading in another unit than its code's: said, never converted. */
export const recordedIn = (unit: string, codeUnit: string): string =>
  `Reported in ${unit}, not the usual ${codeUnit}`;
export const NO_VALUE_SECTION = "Other Anchor biomarkers (no value)";

/** How wearable sources that overlapped on a day were resolved (#464, docs/wearable-sources.md). */
export const SOURCES_AGREE = "Sources agree";
export const SOURCE_ON_EVIDENCE = "Source chosen on published evidence";
export const VALUE_HELD_BACK = "Held back";
export const NO_SOURCE_CHOSEN = "No source chosen";

/**
 * Vitals and lab values outside Anchor are not Anchor markers, so each gets
 * its own part, and only when there are any.
 */
export const valueCount = (
  withValues: number,
  anchorTotal: number,
  vitals: number,
  otherLabs = 0,
): string =>
  `${withValues} with values · ${anchorTotal} in Anchor v3` +
  (otherLabs > 0 ? ` · ${otherLabs} other lab value${otherLabs === 1 ? "" : "s"}` : "") +
  (vitals > 0 ? ` · ${vitals} vital${vitals === 1 ? "" : "s"}` : "");

export const RANGE_NOT_CHOSEN = "The published range depends on sex, age or timing";
export const D11_NO_POSITION = "No position: Anchor flags this unit (open-twin D11)";

export const publishedRange = (range: string): string =>
  `Published range ${range} · Anchor v3`;

export const unitMismatch = (unit: string, rangeUnit: string): string =>
  `No position: measured in ${unit}, range in ${rangeUnit}`;

export const POSITION_TEXT: Readonly<
  Record<Exclude<IntervalPosition, "unknown">, string>
> = {
  below: "Below the published range",
  within: "Within the published range",
  above: "Above the published range",
};

/** On an organ's card: the marker furthest from its published range, and where it sits. */
export const organStatusLine = (status: OrganStatus): string =>
  `Range position: ${status.label} · ${POSITION_TEXT[status.position]}`;

/** How the anatomy Highlight select names a highlight a row set. */
export const highlightFromLabel = (
  kind: "marker" | "vital" | "lab",
  label: string,
): string =>
  `${kind === "vital" ? "From vital" : kind === "lab" ? "From lab value" : "From biomarker"}: ${label}`;

export const LAB_SOURCE_LABEL = "Lab values from";
export const COHORT_FAILED = "Could not load synthetic lab values.";
export const LAB_SOURCE_NONE = "None";
export const SYNTHETIC_DATA_LABEL = "Synthetic data";
export const DEMO_LABS_NOTE =
  "Lab values of a synthetic cohort person, not of this body. The body and its atlas follow the person's sex; ranges that depend on sex or age get no position here.";

/** A person in the "Lab values from" select, with their sex when it is stored. */
export const personOptionLabel = (
  person: Readonly<{ label: string; sex: "female" | "male" | null }>,
): string => (person.sex ? `${person.label} · ${person.sex}` : person.label);
export const NO_COHORT =
  "No synthetic cohort loaded on this machine, so only the catalogue is listed. Whoever runs TwinLLM here can load one.";
export const SELF_NO_LABS = "No lab source yet. Vitals come from connected wearables.";
export const OTHER_NO_LABS =
  "No lab source for this person yet. Vitals come from their own linked WHOOP.";
export const SEE_WITH_ORGANS = "Switch to Organs to see it.";

export const VITAL_LABEL: Readonly<Record<VitalId, string>> = {
  heartRate: "Heart rate",
  rhr: "Resting heart rate",
  hrv: "Heart rate variability",
  spo2: "Blood oxygen (SpO2)",
  respiration: "Breathing rate",
  sleep: "Sleep",
  strain: "Strain",
  steps: "Steps",
};
