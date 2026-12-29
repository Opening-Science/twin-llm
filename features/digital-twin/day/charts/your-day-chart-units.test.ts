import { expect, test } from "bun:test";

import { chartPresentation, chartUnitFor } from "./your-day-chart-units";

test("reuses a unit rule across measurements without changing the observation timing", () => {
  expect(chartPresentation("g/L", "An analyte", "observation")).toMatchObject({
    label: "mg/dL",
    scale: 100,
    presentation: "points",
  });
  expect(chartPresentation("mg/dL", "Another analyte", "sample")).toMatchObject({
    label: "mg/dL",
    scale: 1,
    presentation: "line",
  });
  expect(chartPresentation("{steps}", "Steps", "interval")).toMatchObject({
    label: "steps",
    axis: "count",
    presentation: "intervals",
  });
  expect(chartPresentation("{steps}/d", "Steps per day", "day").presentation).toBe(
    "daily-summary",
  );
  expect(chartPresentation("ms", "Nightly HRV", "night").presentation).toBe(
    "nightly-summary",
  );
});

test("does not convert unsupported units or infer a line from the unit alone", () => {
  expect(chartUnitFor("mmol/L", "An analyte")).toMatchObject({
    label: "mmol/L",
    scale: 1,
  });
  expect(chartPresentation("mg/dL", "An analyte", undefined).presentation).toBe("points");
  expect(chartUnitFor("/min", "Heart rate").label).toBe("bpm");
  expect(chartUnitFor("/min", "Respiratory rate").label).not.toBe("bpm");
});

test("g/L becomes mg/dL as before, except for markers the catalogue gives in g/L", async () => {
  const { observationCharts } = await import("./your-day-observations");
  const row = (code: string | null, label: string, value: number, at = "12:20") => ({
    id: `${code}-${at}`,
    sourceId: "synthetic-lab",
    source: "Synthetic lab",
    provenance: "entered" as const,
    codeSystem: code ? "http://loinc.org" : null,
    code,
    label,
    unit: "g/L",
    day: "2026-10-27",
    at: `2026-10-27T${at}:00.000Z`,
    value,
    timing: "observation" as const,
    interval_min: 0,
  });
  const view = (code: string | null, label: string) =>
    observationCharts([row(code, label, 1)])[0]!.view;
  // Kept in g/L: total protein and IgG, as the catalogue lists them.
  expect(view("2885-2", "Total protein")).toMatchObject({ label: "g/L", scale: 1 });
  expect(view("2465-3", "IgG")).toMatchObject({ label: "g/L", scale: 1 });
  // As on main: glucose with a code the app does not list, glucose without a
  // code, albumin (not in the catalogue), LDL and triglycerides.
  for (const [code, label] of [
    ["41653-7", "Glucose capillary"],
    [null, "Glucose"],
    ["1751-7", "Albumin"],
    ["13457-7", "LDL cholesterol"],
    ["2571-8", "Triglycerides"],
  ] as const) {
    expect(view(code, label)).toMatchObject({ label: "mg/dL", scale: 100 });
  }
  // 72 g/L keeps total protein's Anchor match: its system, not "Unassigned".
  expect(observationCharts([row("2885-2", "Total protein", 72)])[0]!.system).not.toBe(
    "unassigned",
  );
});
