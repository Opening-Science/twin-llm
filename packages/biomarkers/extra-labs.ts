/**
 * Lab values a synthetic person's record holds that Anchor v3 does not list.
 * TwinLLM-authored and visual only, like `vitals.ts`. The Anchor catalogue
 * stays as open-twin compiles it (docs/biomarkers.md, "From Anchor,
 * unchanged"): these rows stand beside it, never inside it, and a code that
 * Anchor comes to list leaves this table (the tests fail until it does).
 *
 * Why Anchor has none of them: its core set admits a marker only when at least
 * two of its three providers offer it. The workbook's Exclusions sheet leaves
 * out urea (Harnstoff, BM-137) and the urine test strip (Urinstatus, BM-388) on
 * that rule, and its pool of 422 markers has no filtration rate at all. Of the
 * kidney panel it keeps creatinine in serum or plasma (BM-436, `2160-0`).
 *
 * What a row carries, and what it does not:
 * - the LOINC code and name as the cohort's records write them
 *   (`evaluation/cohort-codes.v1.json`; LOINC codes and names are © Regenstrief
 *   Institute, Inc., LOINC licence, see NOTICE);
 * - the UCUM unit of the code's property. A reading is shown in the unit it was
 *   recorded in and nothing is converted;
 * - the Anchor regions it belongs to, read through the same region table as an
 *   Anchor marker's (`region-anatomy.ts`), so it lights the same meshes;
 * - no body system: TwinLLM never assigns one (open-twin D12, D14);
 * - no reference interval. No published range for these codes is in this
 *   repository or in Anchor's workbook, so a value is shown without a position.
 *   A range is added only with its issuer, source and retrieval date, as
 *   Anchor records them.
 */
import { type AnchorRegionId } from "./anchor-layer";

/** The groups the rows were added in, and the order they are listed in. */
export const EXTRA_LAB_SETS = ["filtration"] as const;

export type ExtraLabSet = (typeof EXTRA_LAB_SETS)[number];

export type ExtraLab = Readonly<{
  loincCode: string;
  /** The LOINC long name, as the cohort's records write it. */
  loincDisplay: string;
  /** The UCUM unit of the code's property. */
  unitUcum: string;
  regionIds: readonly AnchorRegionId[];
  set: ExtraLabSet;
  /** What the code's own name says about the method, in plain words. */
  method?: string;
}>;

export const EXTRA_LABS: readonly ExtraLab[] = [
  {
    loincCode: "33914-3",
    loincDisplay:
      "Glomerular filtration rate [Volume Rate/Area] in Serum or Plasma by Creatinine-based formula (MDRD)/1.73 sq M",
    unitUcum: "mL/min/{1.73_m2}",
    regionIds: ["kidney"],
    set: "filtration",
    method: "Estimated from creatinine with the MDRD formula",
  },
];

/** The codes to read for a person, in table order. */
export const EXTRA_LAB_LOINCS: readonly string[] = EXTRA_LABS.map((lab) => lab.loincCode);

export const extraLabByLoinc = (loinc: string): ExtraLab | null =>
  EXTRA_LABS.find((lab) => lab.loincCode === loinc) ?? null;
