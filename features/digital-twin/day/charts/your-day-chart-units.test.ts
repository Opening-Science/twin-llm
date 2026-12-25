import { expect, test } from "bun:test";

import { chartPresentation, chartUnitFor } from "./your-day-chart-units";

test("reuses a unit rule across measurements without changing the observation timing", () => {
  expect(chartPresentation("g/L", "Glucose", "observation", "2345-7")).toMatchObject({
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

test("only glucose in g/L is shown as mg/dL; total protein and albumin keep g/L", async () => {
  const { observationCharts } = await import("./your-day-observations");
  const row = (code: string, label: string, value: number) => ({
    id: code,
    sourceId: "synthetic-lab",
    source: "Synthetic lab",
    provenance: "entered" as const,
    codeSystem: "http://loinc.org",
    code,
    label,
    unit: "g/L",
    day: "2026-10-27",
    at: "2026-10-27T12:20:00.000Z",
    value,
    timing: "observation" as const,
    interval_min: 0,
  });
  const [protein, albumin, glucose] = observationCharts([
    row("2885-2", "Total protein", 72),
    row("1751-7", "Albumin", 45),
    row("2345-7", "Glucose", 0.95),
  ]);
  expect(protein!.view).toMatchObject({ label: "g/L", scale: 1 });
  expect(albumin!.view).toMatchObject({ label: "g/L", scale: 1 });
  expect(glucose!.view).toMatchObject({ label: "mg/dL", scale: 100 });
  // 72 g/L keeps total protein's Anchor match: its system, not "Unassigned".
  expect(protein!.system).not.toBe("unassigned");
});

test("a g/L reading without a code keeps g/L", () => {
  expect(chartUnitFor("g/L", "An analyte")).toMatchObject({ label: "g/L", scale: 1 });
});
