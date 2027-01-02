import { describe, expect, test } from "bun:test";

import { type ReferenceInterval } from "@/packages/biomarkers/anchor-layer";
import { biomarkerById } from "@/packages/biomarkers/catalogue";
import { EXTRA_LABS } from "@/packages/biomarkers/extra-labs";
import { VITAL_ANATOMY } from "@/packages/biomarkers/vitals";

import { linkedRows } from "../environment/pick-part";
import { cohortLiveVitals } from "../live/live-rates";

import {
  D11_NO_POSITION,
  highlightFromLabel,
  NO_RANGE,
  OTHER_LABS_GROUP,
  RANGE_NOT_CHOSEN,
  VITALS_GROUP,
} from "./biomarker-copy";
import {
  englishName,
  latestVitals,
  noValueOpen,
  cohortVitalRows,
  demoRestingRows,
  extraLabRows,
  ownRows,
  splitByValue,
  valueCountLine,
  markerRows,
  rangeText,
  vitalRows,
  type LabValue,
} from "./biomarker-rows";

// Midday UTC, so the local calendar day is the same in every test time zone.
const LABS: readonly LabValue[] = [
  { loinc: "2571-8", value: 150, unitUcum: "mg/dL", effectiveAt: "2024-11-20T12:00:00Z" },
  { loinc: "4548-4", value: 6.1, unitUcum: "%", effectiveAt: "2025-03-01T12:00:00Z" },
  {
    loinc: "2823-3",
    value: 3.5,
    unitUcum: "mmol/L",
    effectiveAt: "2025-03-01T12:00:00Z",
  },
  { loinc: "2276-4", value: 30, unitUcum: "ug/L", effectiveAt: "2025-03-01T12:00:00Z" },
  { loinc: "718-7", value: 13.41, unitUcum: "g/dL", effectiveAt: "2025-03-01T12:00:00Z" },
];

const rowsById = (labs: readonly LabValue[] | null, context = {}) =>
  new Map(markerRows(labs, context).map((row) => [row.id, row]));

const interval = (low: number | null, high: number | null, unit: string) =>
  ({ low, high, unitUcum: unit }) as ReferenceInterval;

describe("englishName", () => {
  test("the LOINC display up to its bracket, or null when it repeats the German name", () => {
    expect(englishName(biomarkerById("BM-140")!)).toBe("Cholesterol in HDL");
    expect(englishName(biomarkerById("BM-139")!)).toBe(
      "Hemoglobin A1c/Hemoglobin.total in Blood",
    );
    expect(englishName(biomarkerById("BM-107")!)).toBeNull();
  });
});

describe("rangeText", () => {
  test("closed, upper-only and lower-only ranges, grouped as published", () => {
    expect(rangeText(interval(1600, 4490, "ng/mL"))).toBe("1,600–4,490 ng/mL");
    expect(rangeText(interval(null, 5, "mg/L"))).toBe("≤ 5 mg/L");
    expect(rangeText(interval(40, null, "mg/dL"))).toBe("≥ 40 mg/dL");
    expect(rangeText(interval(4.63, 204, "ng/mL"))).toBe("4.63–204 ng/mL");
    expect(rangeText(interval(null, 5.7, "%"))).toBe("≤ 5.7%");
    expect(rangeText(interval(null, null, "%"))).toBeNull();
  });
});

describe("markerRows", () => {
  test("all 67 markers, grouped by Anchor system, German names in order", () => {
    const rows = markerRows(null);
    expect(rows).toHaveLength(67);
    expect([...new Set(rows.map((row) => row.group))]).toEqual([
      "Musculoskeletal",
      "Cardiovascular",
      "Digestive",
      "Metabolic",
      "Endocrine",
      "Reproductive",
    ]);
    expect(rows.slice(0, 5).map((row) => [row.id, row.label])).toEqual([
      ["bm:BM-063", "Calcium"],
      ["bm:BM-078", "Creatinkinase (CK)"],
      ["bm:BM-434", "CTX (Beta-Crosslaps)"],
      ["bm:BM-435", "Desoxypyridinolin (DPD)"],
      ["bm:BM-401", "Vitamin D (25-OH)"],
    ]);
    expect(rows.every((row) => row.value === null)).toBe(true);
  });

  test("a bound is inclusive: triglycerides at 150 sit within 44–150", () => {
    expect(rowsById(LABS).get("bm:BM-383")).toMatchObject({
      label: "Triglyceride",
      value: "150 mg/dL",
      details: [
        "Published range 44–150 mg/dL · Anchor v3",
        "Within the published range · 20 Nov 2024",
      ],
    });
  });

  test("above and below, worded neutrally with the day measured", () => {
    const rows = rowsById(LABS);
    expect(rows.get("bm:BM-139")).toMatchObject({
      value: "6.1%",
      details: [
        "Published range ≤ 5.7% · Anchor v3",
        "Above the published range · 1 Mar 2025",
      ],
    });
    expect(rows.get("bm:BM-177")?.details).toEqual([
      "Published range 3.6–5.5 mmol/L · Anchor v3",
      "Below the published range · 1 Mar 2025",
    ]);
  });

  test("ranges that need sex or age get none without them, and units are never converted", () => {
    expect(rowsById(LABS).get("bm:BM-107")).toMatchObject({
      value: "30 ug/L",
      details: [RANGE_NOT_CHOSEN, "1 Mar 2025"],
    });
    expect(
      rowsById(LABS, { sex: "male", ageYears: 40 }).get("bm:BM-107")?.details,
    ).toEqual([
      "Published range 21.8–275 ng/mL · Anchor v3",
      "No position: measured in ug/L, range in ng/mL · 1 Mar 2025",
    ]);
  });

  test("no published range, and Anchor's BLOCKING unit flag", () => {
    const rows = rowsById(LABS);
    expect(rows.get("bm:BM-423")).toMatchObject({
      value: "13.41 g/dL",
      details: [NO_RANGE, "1 Mar 2025"],
    });
    expect(rows.get("bm:BM-060")?.details).toEqual([
      "Published range 37.4–101 ug/L · Anchor v3",
      D11_NO_POSITION,
    ]);
  });

  test("search finds a row by Anchor id, LOINC code or English name", () => {
    expect(rowsById(null).get("bm:BM-140")?.search).toBe(
      "BM-140 2085-9 Cholesterol in HDL",
    );
  });
});

describe("vitals", () => {
  const METRICS = [
    { key: "whoop.cycle.avg_hr.2026-10-16", label: "Avg HR", value: 70, unit: "bpm" },
    { key: "sleep.hr.2026-10-14", label: "Sleep HR", value: 58, unit: "bpm" },
    { key: "sleep.hr.2026-10-15", label: "Sleep HR", value: 61, unit: "bpm" },
    { key: "google.steps.2026-10-15", label: "Steps", value: 8012, unit: "" },
    { key: "readiness.score.2026-10-15", label: "Readiness", value: 80 },
  ];

  test("first source in the table that has data, newest day; composite scores ignored", () => {
    expect(
      latestVitals(METRICS).map(({ vital, metric }) => [vital, metric?.key]),
    ).toEqual([
      ["heartRate", "sleep.hr.2026-10-15"],
      ["steps", "google.steps.2026-10-15"],
    ]);
  });

  test("one day from all three: Oura, then WHOOP, then Google Health, never mixed", () => {
    const hrv = [
      {
        key: "google.daily-heart-rate-variability.2026-10-15",
        label: "HRV",
        value: 52,
        unit: "ms",
      },
      { key: "whoop.recovery.hrv.2026-10-15", label: "HRV", value: 48, unit: "ms" },
      { key: "sleep.hrv.2026-10-15", label: "HRV", value: 45, unit: "ms" },
    ];
    const picked = (metrics: typeof hrv) => latestVitals(metrics)[0]?.metric?.key;
    expect(picked(hrv)).toBe("sleep.hrv.2026-10-15");
    expect(picked(hrv.slice(0, 2))).toBe("whoop.recovery.hrv.2026-10-15");
    expect(picked(hrv.slice(0, 1))).toBe(
      "google.daily-heart-rate-variability.2026-10-15",
    );
  });

  test("rows under Vitals with the source's own label, its name and day (#464)", () => {
    const [heart, steps] = vitalRows(latestVitals(METRICS));
    expect(heart).toMatchObject({
      id: "vital:heartRate",
      label: "Heart rate",
      english: "Average heart rate during sleep",
      group: VITALS_GROUP,
      value: "61 bpm",
      details: [
        "From Oura, 15 Oct 2026",
        "WHOOP also records this; Oura comes first in a fixed order, so its reading is shown.",
      ],
    });
    expect(steps).toMatchObject({
      id: "vital:steps",
      label: "Steps",
      details: ["Steps; the whole system is shown", "From Google Health, 15 Oct 2026"],
    });
  });

  test("a related measure from another source is named, the shown one never among them", () => {
    expect(latestVitals(METRICS).map((reading) => reading.alsoRecordedBy)).toEqual([
      ["whoop"],
      [],
    ]);
  });

  test("the same measure from two sources: the newest day, whichever source (#464)", () => {
    const rhr = latestVitals([
      { key: "google.daily-resting-heart-rate.2026-10-16", label: "RHR", value: 55 },
      { key: "whoop.recovery.rhr.2026-10-15", label: "RHR", value: 54, unit: "bpm" },
    ]);
    expect(vitalRows(rhr)[0]?.details).toEqual(["From Google Health, 16 Oct 2026"]);
    expect(vitalRows(rhr)[0]?.sourceStatus).toBeNull();
  });

  test("a day's main sleep wins over a short rest listed first", () => {
    // Synthetic Oura-shaped keys: a 2-minute rest and a 7 h 12 min night on one day.
    const sleep = [
      { key: "sleep.duration.rest.2026-10-15", label: "Rest", value: 2, unit: "min" },
      {
        key: "sleep.duration.long_sleep.2026-10-15",
        label: "Night",
        value: 432,
        unit: "min",
      },
      { key: "sleep.duration.late_nap.2026-10-15", label: "Nap", value: 25, unit: "min" },
      {
        key: "sleep.duration.long_sleep.2026-10-14",
        label: "Old",
        value: 480,
        unit: "min",
      },
    ];
    const [row] = vitalRows(latestVitals(sleep));
    expect(row).toMatchObject({
      id: "vital:sleep",
      english: "Total sleep duration",
      value: "7 h 12 min",
      details: [
        "Sleep; open-twin files sleep and recovery under the nervous system",
        "From Oura, 15 Oct 2026",
      ],
      search: "sleep.duration.long_sleep.2026-10-15",
    });
    expect(latestVitals([sleep[0]!, sleep[2]!])).toEqual([]);
  });

  test("after a day with only a nap, the night before stays the newest", () => {
    // Heart rate is read from one source, HRV is compared across sources.
    const of = (stem: string, day: string, value: number, unit: string) => ({
      key: `${stem}.${day}`,
      label: "Synthetic",
      value,
      unit,
    });
    const shown = latestVitals([
      of("sleep.hr.long_sleep", "2026-10-17", 56, "bpm"),
      of("sleep.hr.late_nap", "2026-10-18", 70, "bpm"),
      of("sleep.hrv.long_sleep", "2026-10-17", 52, "ms"),
      of("sleep.hrv.late_nap", "2026-10-18", 38, "ms"),
    ]);
    expect(shown.map(({ metric }) => metric?.key).sort()).toEqual([
      "sleep.hr.long_sleep.2026-10-17",
      "sleep.hrv.long_sleep.2026-10-17",
    ]);
  });
});

describe("vitals: how overlapping sources were resolved (#464)", () => {
  // Synthetic readings as the server leaves them after the source rules.
  const AGREE =
    "WHOOP agrees (WHOOP 54 ms): within 5.4 ms, the larger of 5 ms and 10% of the highest reading. Oura's reading is shown.";
  const EVIDENCE =
    "Sources disagree (WHOOP 61 ms). Oura is used: published validation grades it good for HRV (WHOOP no published grade).";
  const HELD =
    "Held back: WHOOP and Google Health disagree on resting heart rate, and no published validation covers these sources for it.";
  const hrv = (line: string, kind: "agree" | "evidence") => ({
    key: "sleep.hrv.long_sleep.2026-10-15",
    label: "HRV",
    value: 52,
    unit: "ms",
    sourceRule: { kind, line },
  });
  const heldRhr = {
    measure: "resting-heart-rate" as const,
    day: "2026-10-16",
    keys: ["whoop.recovery.rhr.2026-10-16", "google.daily-resting-heart-rate.2026-10-16"],
    sources: ["whoop" as const, "google_health" as const],
    reason: "no_evidence" as const,
    line: HELD,
  };

  test("agreement: the rule line and the Sources agree status", () => {
    expect(vitalRows(latestVitals([hrv(AGREE, "agree")]))[0]).toMatchObject({
      value: "52 ms",
      details: [
        "Reflects autonomic regulation, measured from beat-to-beat timing at the heart",
        "From Oura, 15 Oct 2026",
        AGREE,
      ],
      sourceStatus: { tone: "ok", label: "Sources agree" },
    });
  });

  test("disagreement: the source used, the rule, and its status", () => {
    expect(vitalRows(latestVitals([hrv(EVIDENCE, "evidence")]))[0]).toMatchObject({
      value: "52 ms",
      details: [
        "Reflects autonomic regulation, measured from beat-to-beat timing at the heart",
        "From Oura, 15 Oct 2026",
        EVIDENCE,
      ],
      sourceStatus: { tone: "neutral", label: "Source chosen on published evidence" },
    });
  });

  test("no decision: a newer day held back shows Held back, not an older number", () => {
    const older = {
      key: "whoop.recovery.rhr.2026-10-15",
      label: "RHR",
      value: 54,
      unit: "bpm",
    };
    expect(vitalRows(latestVitals([older], [heldRhr]))[0]).toEqual({
      id: "vital:rhr",
      label: "Resting heart rate",
      english: null,
      group: VITALS_GROUP,
      value: "Held back",
      details: [HELD],
      search: "rhr",
      source: { kind: "vital", anatomy: VITAL_ANATOMY.rhr },
      sourceStatus: { tone: "warn", label: "No source chosen" },
    });
    const newer = { ...older, key: "whoop.recovery.rhr.2026-10-17" };
    expect(vitalRows(latestVitals([newer], [heldRhr]))[0]?.value).toBe("54 bpm");
  });

  test("a stored rule that is not well formed is not shown", () => {
    const malformed = {
      ...hrv(AGREE, "agree"),
      sourceRule: { kind: "other", line: "x" },
    };
    const [row] = vitalRows(latestVitals([malformed]));
    expect(row?.details).toEqual([
      "Reflects autonomic regulation, measured from beat-to-beat timing at the heart",
      "From Oura, 15 Oct 2026",
    ]);
    expect(row?.sourceStatus).toBeNull();
  });
});

describe("highlightFromLabel", () => {
  test("names the row kind for the anatomy Highlight select", () => {
    expect(highlightFromLabel("marker", "Gamma-GT (GGT)")).toBe(
      "From biomarker: Gamma-GT (GGT)",
    );
    expect(highlightFromLabel("vital", "Heart rate")).toBe("From vital: Heart rate");
  });
});

describe("valued rows first", () => {
  // The LOINC codes a synthetic cohort person (synthea-v4-seed42) has values for.
  const COHORT_LOINCS = [
    "2085-9",
    "2093-3",
    "2160-0",
    "2571-8",
    "2823-3",
    "2951-2",
    "4544-3",
    "6690-2",
    "718-7",
    "777-3",
    "785-6",
    "786-4",
    "787-2",
    "789-8",
  ];
  const cohort = markerRows(
    COHORT_LOINCS.map((loinc) => ({
      loinc,
      value: 1,
      unitUcum: "1",
      effectiveAt: "2025-03-01T12:00:00Z",
    })),
  );

  test("Demo: valued markers in their Anchor groups, in order, then the rest", () => {
    const { withValues, without } = splitByValue(cohort);
    expect(withValues.map((row) => [row.id, row.group])).toEqual([
      ["bm:BM-072", "Cardiovascular"],
      ["bm:BM-140", "Cardiovascular"],
      ["bm:BM-383", "Cardiovascular"],
      ["bm:BM-425", "Metabolic"],
      ["bm:BM-424", "Metabolic"],
      ["bm:BM-423", "Metabolic"],
      ["bm:BM-177", "Metabolic"],
      ["bm:BM-436", "Metabolic"],
      ["bm:BM-426", "Metabolic"],
      ["bm:BM-429", "Metabolic"],
      ["bm:BM-430", "Metabolic"],
      ["bm:BM-428", "Metabolic"],
      ["bm:BM-286", "Metabolic"],
      ["bm:BM-427", "Metabolic"],
    ]);
    expect(without.slice(0, 3).map((row) => row.id)).toEqual([
      "bm:BM-063",
      "bm:BM-078",
      "bm:BM-434",
    ]);
    expect(without).toHaveLength(53);
    expect(valueCountLine(cohort)).toBe("14 with values · 67 in Anchor v3");
  });

  test("Self-shaped: only the wearable Vitals group has values", () => {
    const rows = [
      ...markerRows(null),
      ...vitalRows(
        latestVitals([
          { key: "sleep.hr.2026-10-15", label: "Sleep HR", value: 61, unit: "bpm" },
          { key: "google.steps.2026-10-15", label: "Steps", value: 8012, unit: "" },
        ]),
      ),
    ];
    const { withValues, without } = splitByValue(rows);
    expect(withValues.map((row) => [row.id, row.group])).toEqual([
      ["vital:heartRate", "Vitals"],
      ["vital:steps", "Vitals"],
    ]);
    expect(without).toHaveLength(67);
    expect(valueCountLine(rows)).toBe("0 with values · 67 in Anchor v3 · 2 vitals");
    expect(valueCountLine(rows.slice(0, -1))).toBe(
      "0 with values · 67 in Anchor v3 · 1 vital",
    );
  });

  test("Demo-shaped: the synthetic person's own rates are Vitals rows", () => {
    const live = cohortLiveVitals(
      [
        {
          loinc: "8867-4",
          value: 71.6,
          unitUcum: "/min",
          effectiveAt: "2026-10-15T08:00:00.000Z",
        },
        {
          loinc: "9279-1",
          value: 14,
          unitUcum: "/min",
          effectiveAt: "2026-10-15T08:00:00.000Z",
        },
      ],
      "Synthetic person 3",
    );
    const rows = cohortVitalRows(live);
    expect(rows.map((row) => [row.id, row.label, row.group, row.value])).toEqual([
      ["vital:heartRate", "Heart rate", "Vitals", "72 bpm"],
      ["vital:respiration", "Breathing rate", "Vitals", "14 per min"],
    ]);
    expect(rows[0]?.details).toEqual(["From Synthetic person 3, 15 Oct 2026"]);
  });

  test("a rate the live twin refuses, or does not have, gets no row", () => {
    const wrongUnit = {
      loinc: "8867-4",
      value: 72,
      unitUcum: "Hz",
      effectiveAt: "2026-10-15T08:00:00.000Z",
    };
    expect(cohortVitalRows(cohortLiveVitals([wrongUnit], "Synthetic person 3"))).toEqual(
      [],
    );
    expect(cohortVitalRows(cohortLiveVitals(null, ""))).toEqual([]);
  });

  test("the demo person's resting heart rate reads as on the card under the body, and says whose it is", () => {
    expect(demoRestingRows(null)).toEqual([]);
    const [row] = demoRestingRows(53.6);
    expect([row?.label, row?.group, row?.value]).toEqual([
      "Resting heart rate",
      "Vitals",
      "54 bpm",
    ]);
    expect(row?.details).toEqual(["From the demo person, last night"]);
    const theirs = cohortVitalRows(
      cohortLiveVitals(
        [
          {
            loinc: "8867-4",
            value: 72,
            unitUcum: "/min",
            effectiveAt: "2026-10-15T12:00:00.000Z",
          },
        ],
        "Synthetic person 3",
      ),
    );
    expect(theirs).toHaveLength(1);
    // Never counted as one of the chosen person's values.
    expect(ownRows([...theirs, row!])).toEqual(theirs);
  });

  test("the no-value section opens for a choice, a search hit or the selected row", () => {
    const closed = { userOpen: false, query: "", matches: 0, selectedInside: false };
    expect(noValueOpen(closed)).toBe(false);
    expect(noValueOpen({ ...closed, userOpen: true })).toBe(true);
    expect(noValueOpen({ ...closed, query: "ferritin", matches: 1 })).toBe(true);
    expect(noValueOpen({ ...closed, query: "ferritin", matches: 0 })).toBe(false);
    expect(noValueOpen({ ...closed, query: "  ", matches: 53 })).toBe(false);
    expect(noValueOpen({ ...closed, selectedInside: true })).toBe(true);
  });
});

describe("lab values outside Anchor", () => {
  // Midday UTC, so the local calendar day is the same in every test time zone.
  const FILTRATION: LabValue = {
    loinc: "33914-3",
    value: 66.3,
    unitUcum: "mL/min/{1.73_m2}",
    effectiveAt: "2025-02-11T12:00:00Z",
  };

  test("a reading gets a row of its own: reader's name, readable unit, method, day, and no range", () => {
    expect(extraLabRows([FILTRATION])).toEqual([
      {
        id: "lab:33914-3",
        label: "eGFR",
        english: null,
        group: OTHER_LABS_GROUP,
        value: "66.3 mL/min/1.73 m²",
        details: [
          NO_RANGE,
          "11 Feb 2025 · shown as recorded, not worked out from the creatinine",
        ],
        search:
          "33914-3 Glomerular filtration rate [Volume Rate/Area] in Serum or Plasma by Creatinine-based formula (MDRD)/1.73 sq M",
        source: {
          kind: "lab",
          anatomy: {
            targets: [
              { hraGroups: ["kidney", "renalpelvis"], bodyParts3dSystem: "endocrine" },
            ],
          },
        },
      },
    ]);
  });

  test("urea nitrogen and creatinine in blood: named apart from the serum codes", () => {
    const at = "2025-02-11T12:00:00Z";
    const rows = extraLabRows([
      { loinc: "38483-4", value: 1.1, unitUcum: "mg/dL", effectiveAt: at },
      { loinc: "6299-2", value: 14.25, unitUcum: "mg/dL", effectiveAt: at },
      { loinc: "3094-0", value: 16, unitUcum: "mg/dL", effectiveAt: at },
    ]);
    expect(rows.map((row) => [row.id, row.label, row.value, row.details])).toEqual([
      ["lab:3094-0", "Urea nitrogen", "16 mg/dL", [NO_RANGE, "11 Feb 2025"]],
      ["lab:6299-2", "Urea nitrogen in blood", "14.25 mg/dL", [NO_RANGE, "11 Feb 2025"]],
      ["lab:38483-4", "Creatinine in blood", "1.1 mg/dL", [NO_RANGE, "11 Feb 2025"]],
    ]);
  });

  test("the urine values: the albumin to creatinine ratio and the test strip's protein", () => {
    const at = "2025-02-11T12:00:00Z";
    const rows = extraLabRows([
      { loinc: "5804-0", value: 12.6, unitUcum: "mg/dL", effectiveAt: at },
      { loinc: "14959-1", value: 8.31, unitUcum: "mg/g", effectiveAt: at },
    ]);
    expect(rows.map((row) => [row.id, row.label, row.value, row.details])).toEqual([
      [
        "lab:14959-1",
        "Urine albumin to creatinine ratio",
        "8.31 mg/g",
        [
          "Published range ≤ 30 mg/g · IMD Labor Berlin-Potsdam",
          "Within the published range · 11 Feb 2025",
        ],
      ],
      [
        "lab:5804-0",
        "Protein in urine, amount",
        "12.6 mg/dL",
        [NO_RANGE, "11 Feb 2025 · by test strip"],
      ],
    ]);
    expect(valueCountLine(rows)).toBe(
      "0 with values · 0 in Anchor v3 · 2 other lab values",
    );
  });

  test("the ratio against its range: above it, and no position in another unit", () => {
    const ratio = { ...FILTRATION, loinc: "14959-1", unitUcum: "mg/g" };
    const last = (reading: LabValue) => extraLabRows([reading])[0]?.details.at(-1);
    expect(last({ ...ratio, value: 30 })).toBe(
      "Within the published range · 11 Feb 2025",
    );
    expect(last({ ...ratio, value: 30.1 })).toBe(
      "Above the published range · 11 Feb 2025",
    );
    expect(last({ ...ratio, value: 3, unitUcum: "mg/mmol" })).toBe(
      "No position: measured in mg/mmol, range in mg/g · 11 Feb 2025",
    );
  });

  test("the liver values: a range by sex and age, a range for any adult, and none", () => {
    const at = "2025-02-11T12:00:00Z";
    const rows = extraLabRows([
      { loinc: "1751-7", value: 4.4, unitUcum: "g/dL", effectiveAt: at },
      { loinc: "1975-2", value: 0.62, unitUcum: "mg/dL", effectiveAt: at },
      { loinc: "6768-6", value: 71, unitUcum: "U/L", effectiveAt: at },
    ]);
    expect(rows.map((row) => [row.id, row.label, row.value, row.details])).toEqual([
      [
        "lab:6768-6",
        "Alkaline phosphatase",
        "71 U/L",
        ["The published range depends on sex and age", "11 Feb 2025"],
      ],
      [
        "lab:1975-2",
        "Bilirubin",
        "0.62 mg/dL",
        [
          "Published range 0.12–1.23 mg/dL · IMD Labor Berlin-Potsdam",
          "Within the published range · 11 Feb 2025",
        ],
      ],
      ["lab:1751-7", "Albumin", "4.4 g/dL", [NO_RANGE, "11 Feb 2025"]],
    ]);
  });

  test("bilirubin against its range: both bounds belong to it", () => {
    const at = (value: number) =>
      extraLabRows([
        { ...FILTRATION, loinc: "1975-2", unitUcum: "mg/dL", value },
      ])[0]?.details.at(-1);
    expect(at(0.11)).toBe("Below the published range · 11 Feb 2025");
    expect(at(0.12)).toBe("Within the published range · 11 Feb 2025");
    expect(at(1.23)).toBe("Within the published range · 11 Feb 2025");
    expect(at(1.24)).toBe("Above the published range · 11 Feb 2025");
  });

  test("creatinine in blood lights nothing, as Anchor's creatinine does not (D12)", () => {
    const [row] = extraLabRows([
      {
        loinc: "38483-4",
        value: 1.1,
        unitUcum: "mg/dL",
        effectiveAt: "2025-02-11T12:00:00Z",
      },
    ]);
    expect(row?.source).toEqual({
      kind: "lab",
      anatomy: { targets: [], note: "No single body location" },
    });
    expect(markerRows(null).find((each) => each.id === "bm:BM-436")?.source).toEqual({
      kind: "marker",
      anatomy: { targets: [], note: "No single body location" },
    });
  });

  test("a reading in another unit than its code's says so and is not converted", () => {
    const [row] = extraLabRows([{ ...FILTRATION, unitUcum: "mL/min" }]);
    expect(row?.value).toBe("66.3 mL/min");
    expect(row?.details).toEqual([
      NO_RANGE,
      "Reported in mL/min, not the usual mL/min/1.73 m²",
      "11 Feb 2025 · shown as recorded, not worked out from the creatinine",
    ]);
  });

  test("no reading, no row: an Anchor value or a failed read never makes one", () => {
    expect(extraLabRows(null)).toEqual([]);
    expect(extraLabRows([])).toEqual([]);
    expect(extraLabRows(LABS)).toEqual([]);
  });

  test("rows come in the table's order, whatever order the readings come in", () => {
    const readings = [...EXTRA_LABS]
      .reverse()
      .map((lab) => ({ ...FILTRATION, loinc: lab.loincCode, unitUcum: lab.unitUcum }));
    expect(extraLabRows(readings).map((row) => row.id)).toEqual(
      EXTRA_LABS.map((lab) => `lab:${lab.loincCode}`),
    );
  });

  test("counted apart from Anchor's markers and from vitals", () => {
    const rows = [...markerRows(LABS), ...extraLabRows([FILTRATION])];
    expect(valueCountLine(rows)).toBe(
      `${LABS.length} with values · 67 in Anchor v3 · 1 other lab value`,
    );
    expect(splitByValue(rows).without.some((row) => row.id.startsWith("lab:"))).toBe(
      false,
    );
  });

  test("the row lights the kidney and the kidney's card links it", () => {
    const [row] = extraLabRows([FILTRATION]);
    expect(highlightFromLabel("lab", row!.label)).toBe("From lab value: eGFR");
    const part = (group: string) =>
      ({
        kind: "part",
        label: "",
        layer: "organs",
        system: "endocrine",
        group,
        ontologyId: null,
      }) as const;
    expect(linkedRows(part("kidney"), [row!], "hra")).toEqual([row!]);
    expect(linkedRows(part("renalpelvis"), [row!], "hra")).toEqual([row!]);
    expect(linkedRows(part("liver"), [row!], "hra")).toEqual([]);
  });
});
