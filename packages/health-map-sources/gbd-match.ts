/**
 * Which codes we hold match a Global Burden of Disease cause or risk, and how.
 * Reviewed by the Systems Conductor on 24 Dec 2026, including what is left out.
 *
 * GBD ids, names and which risk GBD models for which cause come from IHME's
 * vivarium gbd-mapping at the commit `packages/gbd-local/cause-table.ts`
 * already cites (BSD-3-Clause; ids and names only, no estimates). Every code
 * on the left is one the synthetic data or the app already uses.
 *
 * `match` says how far the estimate reaches: "same" when the code and the GBD
 * entry name the same thing, "part of" when the code is one part of a wider
 * GBD group, so a screen can say the figure covers more than the code.
 */
import { SYSTEM, type MapCode } from "./shape";

export const GBD_MAPPING_SOURCE = {
  label: "IHME vivarium gbd-mapping (cause and risk ids, BSD-3-Clause)",
  ref: "https://github.com/ihmeuw/vivarium-suite/blob/61376fb6da915e10c7bcc82e2145a2fbe6c2b0b9/libs/gbd-mapping/src/vivarium/gbd_mapping",
} as const;

export type GbdTarget = Readonly<
  { kind: "cause"; id: number; name: string } | { kind: "risk"; id: number; name: string }
>;

export type GbdMatch = Readonly<{
  codes: readonly (MapCode & Readonly<{ display: string }>)[];
  gbd: GbdTarget;
  match: "same" | "part of";
  /** Why the match holds, in plain words. */
  check: string;
}>;

const loinc = (code: string, display: string) => ({
  system: SYSTEM.loinc,
  code,
  display,
});
const snomed = (code: string, display: string) => ({
  system: SYSTEM.snomed,
  code,
  display,
});

export const GBD_MATCHES: readonly GbdMatch[] = [
  {
    codes: [loinc("8480-6", "Systolic blood pressure")],
    gbd: { kind: "risk", id: 107, name: "High systolic blood pressure" },
    match: "same",
    check: "GBD measures this risk as systolic pressure in mmHg.",
  },
  {
    codes: [loinc("1558-6", "Fasting glucose in serum or plasma")],
    gbd: { kind: "risk", id: 105, name: "High fasting plasma glucose" },
    match: "same",
    check: "The same quantity, taken fasting.",
  },
  {
    codes: [
      loinc("18262-6", "LDL cholesterol, direct assay"),
      loinc("13457-7", "LDL cholesterol, calculated"),
      loinc("2089-1", "LDL cholesterol"),
    ],
    gbd: { kind: "risk", id: 367, name: "High LDL cholesterol" },
    match: "same",
    check: "The same quantity.",
  },
  {
    codes: [
      loinc("33914-3", "eGFR (MDRD)"),
      loinc("62238-1", "eGFR (CKD-EPI)"),
      loinc("98979-8", "eGFR (CKD-EPI 2021)"),
    ],
    gbd: { kind: "risk", id: 341, name: "Kidney dysfunction" },
    match: "part of",
    check:
      "GBD defines kidney dysfunction by low eGFR or by albumin in the urine; eGFR is one of the two.",
  },
  {
    codes: [loinc("39156-5", "Body mass index")],
    gbd: { kind: "risk", id: 370, name: "High body-mass index in adults" },
    match: "same",
    check: "The same quantity, for adults only.",
  },
  {
    codes: [snomed("414545008", "Ischaemic heart disease")],
    gbd: { kind: "cause", id: 493, name: "Ischaemic heart disease" },
    match: "same",
    check: "The same condition.",
  },
  {
    codes: [snomed("22298006", "Myocardial infarction")],
    gbd: { kind: "cause", id: 493, name: "Ischaemic heart disease" },
    match: "part of",
    check:
      "A heart attack is one part of ischaemic heart disease, which GBD counts as a whole.",
  },
  {
    codes: [snomed("230690007", "Cerebrovascular accident")],
    gbd: { kind: "cause", id: 494, name: "Stroke" },
    match: "same",
    check: "The same condition.",
  },
  {
    codes: [snomed("44054006", "Type 2 diabetes")],
    gbd: { kind: "cause", id: 976, name: "Type 2 diabetes" },
    match: "same",
    check: "The same condition.",
  },
  {
    codes: [snomed("431855005", "Chronic kidney disease stage 1")],
    gbd: { kind: "cause", id: 589, name: "Chronic kidney disease" },
    match: "part of",
    check:
      "Stage 1 is one part of chronic kidney disease, which GBD counts across all stages.",
  },
];

/** Codes reviewed and left out, with the reason, so nobody adds them by accident. */
export const GBD_LEFT_OUT: readonly Readonly<{ code: string; reason: string }>[] = [
  { code: "LOINC 2345-7", reason: "Random glucose: GBD's risk is fasting glucose." },
  { code: "LOINC 4548-4", reason: "HbA1c: GBD's risk is fasting glucose." },
  {
    code: "LOINC 2160-0",
    reason: "Creatinine is an input to eGFR, not the risk itself.",
  },
  {
    code: "SNOMED 59621000",
    reason:
      "A hypertension diagnosis: GBD's risk is the measured pressure, and hypertension is not a GBD cause.",
  },
  {
    code: "SNOMED 162864005",
    reason: "An obesity finding: GBD's risk is the measured BMI.",
  },
  { code: "RxNorm (all)", reason: "Medicines are neither GBD causes nor risks." },
  { code: "rsID (all)", reason: "GBD has no gene risks." },
];

/** The GBD entry a code matches, or null. */
export const gbdMatchOf = (code: MapCode): GbdMatch | null =>
  GBD_MATCHES.find((row) =>
    row.codes.some((c) => c.system === code.system && c.code === code.code),
  ) ?? null;
