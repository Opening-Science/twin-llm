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
 * kidney panel it keeps creatinine in serum or plasma (BM-436, `2160-0`). The
 * same rule leaves out alkaline phosphatase (BM-007) and bilirubin (BM-056),
 * each offered by one provider; the pool has no albumin.
 *
 * What a row carries, and what it does not:
 * - the LOINC code and name as the cohort's records write them
 *   (`evaluation/cohort-codes.v1.json`; LOINC codes and names are © Regenstrief
 *   Institute, Inc., LOINC licence, see NOTICE);
 * - the UCUM unit of the code's property. A reading is shown in the unit it was
 *   recorded in and nothing is converted;
 * - the Anchor regions it lights, read through the same region table as an
 *   Anchor marker's (`region-anatomy.ts`), so it lights the same meshes;
 * - the one organ whose page lists it, as an HRA organ-group key, like the
 *   reviewed organ table (`organ-map.ts`). The two differ for creatinine:
 *   open-twin D12 gives Anchor's creatinine no single body location, so the
 *   creatinine in blood here lights nothing either, and the kidney's page still
 *   lists both;
 * - no body system: TwinLLM never assigns one (open-twin D12, D14);
 * - reference intervals only where published ones are for the same quantity,
 *   sample and unit, with their issuer, source and retrieval date, as Anchor
 *   records them. Three values have them; the others are shown without a
 *   position (docs/biomarkers.md says why for each).
 */
import { type AnchorRegionId, type ReferenceInterval } from "./anchor-layer";

/** The groups the rows were added in, and the order they are listed in. */
export const EXTRA_LAB_SETS = ["filtration", "blood", "urine", "liver"] as const;

export type ExtraLabSet = (typeof EXTRA_LAB_SETS)[number];

export type ExtraLab = Readonly<{
  loincCode: string;
  /** The LOINC long name, as the cohort's records write it. */
  loincDisplay: string;
  /** The UCUM unit of the code's property. */
  unitUcum: string;
  /** What the row lights; empty for a value with no single body location. */
  regionIds: readonly AnchorRegionId[];
  /** The organ whose page lists the value: an HRA organ-group key. */
  organ: string;
  set: ExtraLabSet;
  /**
   * How the value came about, in plain words that follow the day. Never taken from
   * the code's name alone: the eGFR code names the MDRD formula, and the synthetic
   * records do not follow it (docs/biomarkers.md).
   */
  method?: string;
  /** The published ranges for adults that fit the code, one per population. */
  intervals?: readonly ReferenceInterval[];
}>;

/** A range from "Referenzbereiche Standort Potsdam" (Stand 28.09.2015), adults' tables. */
const imdPotsdam = (
  loincCode: string,
  range: Pick<
    ReferenceInterval,
    "population" | "low" | "high" | "unitUcum" | "referenceRangeText"
  >,
): ReferenceInterval => ({
  id: `lab:${loincCode}:${range.population}`,
  biomarkerId: `lab:${loincCode}`,
  issuer: "IMD Labor Berlin-Potsdam",
  sourceUrl:
    "https://www.imd-berlin.de/fileadmin/user_upload/leistungsverzeichnis_druck/09a_Referenzbereiche_Standort_Potsdam.pdf",
  retrievedAt: "2026-12-29",
  blocked: false,
  ...range,
});

/**
 * "Albumin im Harn bez. auf Crea im H.", men and women: < 30 mg/g creatinine
 * (page 29 of the PDF). A "<" bound is stored as the upper bound, as Anchor
 * stores its own from this document.
 */
const URINE_ALBUMIN_RATIO_INTERVAL = imdPotsdam("14959-1", {
  population: "general_adult",
  low: null,
  high: 30,
  unitUcum: "mg/g",
  referenceRangeText: "< 30",
});

/** "Bilirubin, gesamt", the same for men and women (page 1 of the PDF). */
const BILIRUBIN_INTERVAL = imdPotsdam("1975-2", {
  population: "general_adult",
  low: 0.12,
  high: 1.23,
  unitUcum: "mg/dL",
  referenceRangeText: "0,12 - 1,23",
});

/**
 * "Phosphatase, alkalische (AP)", men and women apart (page 3 of the PDF). The
 * population asks for an age as well: up to 18 the document's own children's table
 * applies (page 15), with bounds up to three times as high.
 */
const ALKALINE_PHOSPHATASE_INTERVALS = [
  imdPotsdam("6768-6", {
    population: "age_>18J_male",
    low: 40.2,
    high: 130,
    unitUcum: "U/L",
    referenceRangeText: "40,2 - 130",
  }),
  imdPotsdam("6768-6", {
    population: "age_>18J_female",
    low: 55,
    high: 105,
    unitUcum: "U/L",
    referenceRangeText: "55 - 105",
  }),
];

export const EXTRA_LABS: readonly ExtraLab[] = [
  {
    loincCode: "33914-3",
    loincDisplay:
      "Glomerular filtration rate [Volume Rate/Area] in Serum or Plasma by Creatinine-based formula (MDRD)/1.73 sq M",
    unitUcum: "mL/min/{1.73_m2}",
    regionIds: ["kidney"],
    organ: "kidney",
    set: "filtration",
    method: "shown as recorded, not worked out from the creatinine",
  },
  {
    loincCode: "3094-0",
    loincDisplay: "Urea nitrogen [Mass/volume] in Serum or Plasma",
    unitUcum: "mg/dL",
    regionIds: ["kidney"],
    organ: "kidney",
    set: "blood",
  },
  {
    loincCode: "6299-2",
    loincDisplay: "Urea nitrogen [Mass/volume] in Blood",
    unitUcum: "mg/dL",
    regionIds: ["kidney"],
    organ: "kidney",
    set: "blood",
  },
  // Anchor's creatinine is the serum or plasma code; D12 keeps it from lighting.
  {
    loincCode: "38483-4",
    loincDisplay: "Creatinine [Mass/volume] in Blood",
    unitUcum: "mg/dL",
    regionIds: [],
    organ: "kidney",
    set: "blood",
  },
  {
    loincCode: "14959-1",
    loincDisplay: "Microalbumin/Creatinine [Mass Ratio] in Urine",
    unitUcum: "mg/g",
    regionIds: ["kidney"],
    organ: "kidney",
    set: "urine",
    intervals: [URINE_ALBUMIN_RATIO_INTERVAL],
  },
  {
    loincCode: "5804-0",
    loincDisplay: "Protein [Mass/volume] in Urine by Test strip",
    unitUcum: "mg/dL",
    regionIds: ["kidney"],
    organ: "kidney",
    set: "urine",
    method: "by test strip",
  },
  // Made in the liver, its bile ducts and bone.
  {
    loincCode: "6768-6",
    loincDisplay: "Alkaline phosphatase [Enzymatic activity/volume] in Serum or Plasma",
    unitUcum: "U/L",
    regionIds: ["liver", "biliary", "bone"],
    organ: "liver",
    set: "liver",
    intervals: ALKALINE_PHOSPHATASE_INTERVALS,
  },
  {
    loincCode: "1975-2",
    loincDisplay: "Bilirubin.total [Mass/volume] in Serum or Plasma",
    unitUcum: "mg/dL",
    regionIds: ["liver", "biliary"],
    organ: "liver",
    set: "liver",
    intervals: [BILIRUBIN_INTERVAL],
  },
  {
    loincCode: "1751-7",
    loincDisplay: "Albumin [Mass/volume] in Serum or Plasma",
    unitUcum: "g/dL",
    regionIds: ["liver"],
    organ: "liver",
    set: "liver",
  },
];

/** The codes to read for a person, in table order. */
export const EXTRA_LAB_LOINCS: readonly string[] = EXTRA_LABS.map((lab) => lab.loincCode);

export const extraLabByLoinc = (loinc: string): ExtraLab | null =>
  EXTRA_LABS.find((lab) => lab.loincCode === loinc) ?? null;

/** The id of a value's row on the Biomarkers tab: `lab:33914-3`. */
export const extraLabRowId = (lab: Pick<ExtraLab, "loincCode">): string =>
  `lab:${lab.loincCode}`;

/** The row ids an organ's page lists, for any of these HRA organ groups, in table order. */
export const extraLabRowIdsOf = (organs: readonly string[]): readonly string[] =>
  EXTRA_LABS.filter((lab) => organs.includes(lab.organ)).map(extraLabRowId);
