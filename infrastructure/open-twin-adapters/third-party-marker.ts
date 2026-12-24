// WHOOP and Oura scores (recovery, strain, readiness, sleep score) have no LOINC
// code: each vendor computes them with its own undisclosed method. They travel as
// Observations under the vendor's own code system, and this step tags each one as
// a third-party marker so no reader takes it for a clinical measure (#1055). The
// list is in docs/biomarkers.md. No server-only so tests can build a bundle from a fixture.
import { SYSTEMS } from "@open-twin/fhir-core";
import type { Bundle, Coding, FhirResource, Observation } from "fhir/r4";

/** TwinLLM's own tag system, the one the thread export's research-use tag uses. */
const TWINLLM_TAG_SYSTEM = "https://opening.science/twinllm";

export const THIRD_PARTY_MARKER_TAG: Readonly<Coding> = {
  system: TWINLLM_TAG_SYSTEM,
  code: "third-party-marker",
  display: "Third-party marker: a vendor's own score, not a clinical measure",
};

/**
 * The vendor codes that are scores. A score in a component (WHOOP workout strain)
 * marks the Observation that carries it; the contributors under an Oura score
 * are covered by their parent's code.
 */
export const VENDOR_SCORE_CODES: Readonly<Record<string, readonly string[]>> = {
  [SYSTEMS.WHOOP]: [
    "recovery-score",
    "day-strain",
    "sleep-performance",
    "workout-strain",
  ],
  [SYSTEMS.OURA]: [
    "readiness-score",
    "sleep-score",
    "activity-score",
    "resilience-level",
  ],
};

const isScore = (coding: Coding): boolean =>
  coding.system !== undefined &&
  coding.code !== undefined &&
  (VENDOR_SCORE_CODES[coding.system] ?? []).includes(coding.code);

export const carriesVendorScore = (observation: Observation): boolean =>
  [observation.code, ...(observation.component ?? []).map((c) => c.code)].some(
    (concept) => (concept.coding ?? []).some(isScore),
  );

const isMarkerTag = (tag: Coding): boolean =>
  tag.system === THIRD_PARTY_MARKER_TAG.system &&
  tag.code === THIRD_PARTY_MARKER_TAG.code;

/** Adds the tag once to every Observation that carries a vendor score; leaves the rest untouched. */
export const withThirdPartyMarkers = (bundle: Bundle): Bundle => ({
  ...bundle,
  entry: bundle.entry?.map((entry) => {
    const resource = entry.resource as FhirResource | undefined;
    if (resource?.resourceType !== "Observation" || !carriesVendorScore(resource)) {
      return entry;
    }
    const tags = resource.meta?.tag ?? [];
    if (tags.some(isMarkerTag)) return entry;
    return {
      ...entry,
      resource: {
        ...resource,
        meta: { ...resource.meta, tag: [...tags, { ...THIRD_PARTY_MARKER_TAG }] },
      },
    };
  }),
});
