import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { listBiomarkers } from "@/packages/biomarkers/catalogue";

import {
  COHORT_FAILED,
  NO_RANGE,
  SYNTHETIC_DATA_LABEL,
} from "../biomarkers/biomarker-copy";
import { cohortVitalRows, extraLabRows, markerRows } from "../biomarkers/biomarker-rows";
import { cohortLiveVitals, COHORT_VITAL_LOINCS } from "../live/live-rates";
import { organDataRows, type OrganDataPage } from "./organ-data";
import { OrganDataView } from "./organ-data-panel";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";

const DAY = "2026-03-01T08:00:00.000Z";
const PERSON = "Synthetic person 1";

/** A synthetic record with a value for these catalogue markers, by their Anchor name. */
const record = (names: readonly string[]) =>
  listBiomarkers()
    .filter((marker) => names.includes(marker.nameDe))
    .map((marker) => ({
      loinc: marker.loincCode,
      value: 4.2,
      unitUcum: "mmol/L",
      effectiveAt: DAY,
    }));

const vitals = cohortLiveVitals(
  [
    {
      loinc: COHORT_VITAL_LOINCS.heartRate,
      value: 62,
      unitUcum: "/min",
      effectiveAt: DAY,
    },
    {
      loinc: COHORT_VITAL_LOINCS.respiration,
      value: 14,
      unitUcum: "/min",
      effectiveAt: DAY,
    },
  ],
  PERSON,
);

const rows = [
  ...markerRows(record(["Kalium", "Calprotectin", "GOT (ASAT)", "Kreatinin"])),
  ...cohortVitalRows(vitals),
];

const page = (
  main: string,
  system: OrganDataPage["system"],
  attached: string[] = [],
) => ({
  main: [main],
  attached,
  system,
});

describe("organDataRows", () => {
  test("lists the person's values that belong to the organ, and no others", () => {
    const kidney = organDataRows(
      page("kidney", "endocrine", ["renalpelvis", "ureter"]),
      rows,
    );
    expect(kidney.map((row) => row.label)).toEqual(["Kreatinin", "Kalium"]);
    expect(kidney.find((row) => row.label === "Kalium")?.value).toBe("4.2 mmol/L");
    expect(
      organDataRows(page("liver", "metabolic"), rows).map((row) => row.label),
    ).toEqual(["GOT (ASAT)"]);
  });

  test("a marker the organ table gives to the organ is listed, and first", () => {
    const kidney = organDataRows(page("kidney", "endocrine"), rows);
    expect(kidney.map((row) => row.label)).toEqual(["Kreatinin", "Kalium"]);
    // Not on another organ's page.
    expect(
      organDataRows(page("liver", "metabolic"), rows).map((row) => row.label),
    ).not.toContain("Kreatinin");
  });

  test("a vital belongs to the organ it measures", () => {
    expect(
      organDataRows(page("heart", "cardiovascular"), rows).map((row) => row.id),
    ).toEqual(["vital:heartRate"]);
    expect(organDataRows(page("lung", "respiratory"), rows).map((row) => row.id)).toEqual(
      ["vital:respiration"],
    );
  });

  test("a linked marker the person has no value for is not listed", () => {
    // Natrium is linked to the kidney too, but this record has none.
    const kidney = organDataRows(page("kidney", "endocrine"), rows);
    expect(kidney.map((row) => row.label)).not.toContain("Natrium");
  });

  test("a value linked through two of the page's parts is listed once", () => {
    const kidney = organDataRows(page("kidney", "endocrine", ["renalpelvis"]), rows);
    expect(kidney.map((row) => row.label)).toEqual(["Kreatinin", "Kalium"]);
  });

  test("a record whose kidney values Anchor does not list still fills the kidney's page", () => {
    // What Synthetic person 1's record holds: none of these is an Anchor marker.
    const blood = extraLabRows(
      [
        ["33914-3", "mL/min/{1.73_m2}"],
        ["6299-2", "mg/dL"],
        ["38483-4", "mg/dL"],
        ["5804-0", "mg/dL"],
      ].map(([loinc, unitUcum]) => ({
        loinc: loinc!,
        value: 20,
        unitUcum: unitUcum!,
        effectiveAt: DAY,
      })),
    );
    expect(blood).toHaveLength(4);
    const kidney = page("kidney", "endocrine", ["renalpelvis", "ureter"]);
    expect(organDataRows(kidney, blood).map((row) => row.id)).toEqual(
      blood.map((row) => row.id),
    );
    // Beside Anchor's markers, each once and after them.
    expect(organDataRows(kidney, [...rows, ...blood]).map((row) => row.id)).toEqual([
      ...organDataRows(kidney, rows).map((row) => row.id),
      ...blood.map((row) => row.id),
    ]);
    expect(organDataRows(page("liver", "metabolic"), blood)).toEqual([]);
  });

  test("the liver's page lists its values outside Anchor after its markers", () => {
    const blood = extraLabRows(
      [
        ["6768-6", "U/L"],
        ["1975-2", "mg/dL"],
        ["1751-7", "g/dL"],
      ].map(([loinc, unitUcum]) => ({
        loinc: loinc!,
        value: 1,
        unitUcum: unitUcum!,
        effectiveAt: DAY,
      })),
    );
    const liver = page("liver", "metabolic", ["liverducts", "ductsliver"]);
    expect(organDataRows(liver, [...rows, ...blood]).map((row) => row.label)).toEqual([
      "GOT (ASAT)",
      "Alkaline phosphatase",
      "Bilirubin",
      "Albumin",
    ]);
    expect(organDataRows(page("kidney", "endocrine"), blood)).toEqual([]);
  });

  test("an organ nothing is linked to has no rows", () => {
    expect(organDataRows(page("allenbrain", "nervous", ["brain"]), rows)).toEqual([]);
  });
});

/** A sentence as the markup writes it: an apostrophe is a code there. */
const inMarkup = (text: string) => text.replaceAll("'", "&#x27;");

describe("Your data", () => {
  const view = (state: Parameters<typeof OrganDataView>[0]["state"]) =>
    renderToStaticMarkup(<OrganDataView state={state} organ="right kidney" />);

  test("shows each value with its name, where it lies and its day", () => {
    const html = view({
      kind: "ready",
      person: PERSON,
      rows: organDataRows(page("kidney", "endocrine"), rows),
    });
    expect(html).toContain(`>${ORGAN_PAGE_COPY.yourData}</h2>`);
    // One language: the English name, without the catalogue's German one beside it.
    expect(html).toContain(">Potassium</span>");
    expect(html).toContain(">Creatinine</span>");
    expect(html).not.toContain("Kalium");
    expect(html).not.toContain("Kreatinin");
    expect(html).toContain("4.2 mmol/L");
    expect(html).toContain("2026");
    expect(html).toContain(SYNTHETIC_DATA_LABEL);
  });

  test("says once what Anchor v3 is, and only where a line names it", () => {
    const kidney = view({
      kind: "ready",
      person: PERSON,
      rows: organDataRows(page("kidney", "endocrine"), rows),
    });
    expect(kidney.split("Anchor v3 is the Open Science Foundation")).toHaveLength(2);
    const heart = view({
      kind: "ready",
      person: PERSON,
      rows: organDataRows(page("heart", "cardiovascular"), rows),
    });
    expect(heart).not.toContain("Anchor v3");
  });

  test("says once, not under each value, that there is no range to compare with", () => {
    const [none, other, ranged] = extraLabRows(
      ["6299-2", "38483-4", "1975-2"].map((loinc) => ({
        loinc,
        value: 1,
        unitUcum: "mg/dL",
        effectiveAt: DAY,
      })),
    );
    const html = (...list: (typeof none)[]) =>
      view({ kind: "ready", person: PERSON, rows: list.map((row) => row!) });
    for (const markup of [html(none), html(none, other), html(none, ranged)])
      expect(markup).not.toContain(NO_RANGE);
    expect(html(none)).toContain("no range to compare this with yet");
    expect(html(none, other).split("no ranges to compare these with yet")).toHaveLength(
      2,
    );
    expect(html(none, ranged)).toContain("Where no range is shown");
    expect(html(ranged)).toContain("Within the published range");
    expect(html(ranged)).not.toContain("to compare");
  });

  test("a vital says whose record and which day it is from", () => {
    const html = view({
      kind: "ready",
      person: PERSON,
      rows: organDataRows(page("heart", "cardiovascular"), rows),
    });
    expect(html).toContain(`From ${PERSON}`);
  });

  test("says so in a sentence when nothing is linked to the organ", () => {
    const html = view({ kind: "ready", person: PERSON, rows: [] });
    expect(html).toContain("No values for the right kidney yet.");
    expect(html).not.toContain("<ul");
  });

  test("says that it is loading, that the read failed, or that no cohort is loaded", () => {
    expect(view({ kind: "loading" })).toContain(ORGAN_PAGE_COPY.dataLoading);
    expect(view({ kind: "loading" })).toContain('role="status"');
    expect(view({ kind: "failed" })).toContain(`role="alert"`);
    expect(view({ kind: "failed" })).toContain(COHORT_FAILED);
    expect(view({ kind: "nobody" })).toContain(ORGAN_PAGE_COPY.dataNobody);
    expect(view({ kind: "unknown" })).toContain(inMarkup(ORGAN_PAGE_COPY.dataUnknown));
    expect(view({ kind: "unknown" })).not.toContain(ORGAN_PAGE_COPY.dataNobody);
    // A person's own install says that own values are not here yet, and shows nobody's.
    expect(view({ kind: "own" })).toContain(inMarkup(ORGAN_PAGE_COPY.dataOwn));
    expect(view({ kind: "own" })).not.toContain(SYNTHETIC_DATA_LABEL);
    // No name, no values and no "synthetic data" chip before anything is read.
    expect(view({ kind: "loading" })).not.toContain(SYNTHETIC_DATA_LABEL);
  });
});
