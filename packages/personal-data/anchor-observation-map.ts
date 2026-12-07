import { anchorLayer, type AnchorLayer } from "@/packages/biomarkers/anchor-layer";

import { LAB_TEST_NAMES, unitFits } from "./lab-test-names";

/**
 * Observations to Anchor biomarkers, a first step for #1013.
 *
 * One row per Anchor biomarker (the pinned open-twin catalogue), with the
 * LOINC code and UCUM unit Anchor itself gives it, and the sources in this
 * repo that already produce it. Nothing here invents or downloads a code:
 * every code is Anchor's, and a marker is "mapped" only when the repo
 * already reads it (today: a named row in `LAB_TEST_NAMES`). Every other
 * marker is "to map"; a marker Anchor flags BLOCKING (unit against the LOINC
 * property, open-twin D11) is "blocked" and never maps.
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
  /** The lab test names in this repo that mean the marker (`lab-test-names.ts`). */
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
 * The Anchor biomarker a stored observation is, by its LOINC code and unit:
 * only a mapped marker, and only when the unit fits Anchor's (the same rule
 * as the lab import). Null otherwise, never a guess.
 */
export const anchorForObservation = (
  loinc: string | null,
  unit: string,
  map: readonly AnchorObservationRow[] = ANCHOR_OBSERVATION_MAP,
): string | null => {
  if (loinc === null) return null;
  const row = map.find((one) => one.loinc === loinc && one.status === "mapped");
  return row !== undefined && unitFits(unit.trim(), row.unitUcum)
    ? row.biomarkerId
    : null;
};
