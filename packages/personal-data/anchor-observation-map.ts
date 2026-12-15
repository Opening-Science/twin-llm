import { anchorLayer, type AnchorLayer } from "@/packages/biomarkers/anchor-layer";

import { LAB_TEST_NAMES, unitFits } from "./lab-test-names";

/**
 * Observations to Anchor biomarkers, a first step for #1013.
 *
 * One row per Anchor biomarker (the pinned open-twin catalogue), with the
 * LOINC code and UCUM unit Anchor itself gives it, and the sources in this
 * repo that already produce it. Nothing here invents or downloads a code:
 * every code is Anchor's. The status is a label for the clinician review:
 * "mapped" when the repo also knows the marker by lab name (a row in
 * `LAB_TEST_NAMES`), "to map" when it does not yet, and "blocked" when
 * Anchor flags the marker BLOCKING (unit against the LOINC property,
 * open-twin D11). Only "blocked" stops a coded observation matching.
 *
 * Not used for interpretation yet: #1013 is blocked until a clinician has
 * reviewed the mapping, so nothing reads this table to place a value
 * against a reference interval, and answers never carry `kind=contract`.
 */

/** Flip only after the clinician review #1013 waits for. */
export const CLINICIAN_REVIEWED = false;

export type MappingStatus = "mapped" | "to map" | "blocked";

export type AnchorObservationRow = Readonly<{
  biomarkerId: string;
  loinc: string;
  loincDisplay: string;
  /** Anchor's unit, as UCUM. */
  unitUcum: string;
  status: MappingStatus;
  /** The lab test names in this repo that mean the marker (`lab-test-names.ts`); empty for "to map". */
  labNames: readonly string[];
}>;

export const anchorObservationMap = (
  layer: AnchorLayer = anchorLayer,
): readonly AnchorObservationRow[] =>
  layer.biomarkers.map((marker) => {
    const labNames = LAB_TEST_NAMES[marker.id] ?? [];
    return {
      biomarkerId: marker.id,
      loinc: marker.loincCode,
      loincDisplay: marker.loincDisplay,
      unitUcum: marker.unitUcum,
      status: marker.blocked ? "blocked" : labNames.length > 0 ? "mapped" : "to map",
      labNames,
    };
  });

export const ANCHOR_OBSERVATION_MAP = anchorObservationMap();

/**
 * The Anchor biomarker a stored observation is, by its exact LOINC code and
 * a unit that fits Anchor's (the same rule as the lab import). A coded row
 * already names its test, so any marker that is not blocked matches, mapped
 * by lab name or not, as the Biomarkers tab and chat measure names do.
 * Null otherwise, never a guess.
 */
export const anchorForObservation = (
  loinc: string | null,
  unit: string,
  map: readonly AnchorObservationRow[] = ANCHOR_OBSERVATION_MAP,
): string | null => {
  if (loinc === null) return null;
  const row = map.find((one) => one.loinc === loinc && one.status !== "blocked");
  return row !== undefined && unitFits(unit.trim(), row.unitUcum)
    ? row.biomarkerId
    : null;
};
