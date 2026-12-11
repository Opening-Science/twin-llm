import { expect, test } from "bun:test";

import { LOINC_SYSTEM } from "@/packages/query-tools/imported-ports";
import { MEASURES } from "@/packages/personal-data/wearable-measure-codes";

import { buildPickerCatalog } from "./charts/your-day-picker-catalog";
import { observationCharts, type DayObservation } from "./charts/your-day-observations";
import { yourDayReplayFixtures } from "./data/your-day-replay-demo";
import {
  chartsForOrgan,
  mapsToOrgan,
  organForChart,
  organGroups,
  organsForChart,
  yourDayOrgan,
} from "./your-day-organs";

const [first, second] = yourDayReplayFixtures();
const chart = (
  code: string,
  label: string,
  day: string,
  codeSystem: string = LOINC_SYSTEM,
  unit = "mg/dL",
) =>
  observationCharts([
    {
      id: code,
      sourceId: "lab",
      source: "Lab",
      provenance: "imported",
      codeSystem,
      code,
      label,
      unit,
      day,
      at: `${day}T12:00:00Z`,
      value: 100,
      timing: "observation",
      interval_min: 0,
    } satisfies DayObservation,
  ])[0]!;

test("LDL opens Blood vessels and is also listed under Liver, but not Heart", () => {
  const ldl = chart("2089-1", "LDL", first!.selection.day);
  const calcium = chart(
    "2000-8",
    "Calcium",
    first!.selection.day,
    LOINC_SYSTEM,
    "mmol/L",
  );
  const otherSystem = chart("2089-1", "Local code", first!.selection.day, "local");
  expect(organForChart(ldl)).toBe("bloodvasculature");
  expect(organsForChart(ldl)).toEqual([
    "bloodvasculature",
    "liver",
    "liverducts",
    "ductsliver",
  ]);
  expect(organsForChart(calcium)).toEqual([
    "vertebrae",
    "pelvis",
    "sternum",
    "manubrium",
    "knee",
  ]);
  expect(organForChart(otherSystem)).toBeUndefined();
  expect(
    chartsForOrgan("bloodvasculature", [ldl, calcium, otherSystem], first!.chartData),
  ).toEqual([ldl]);
  expect(chartsForOrgan("heart", [ldl], first!.chartData)).toEqual([]);
  expect(chartsForOrgan("liver", [ldl], first!.chartData)).toEqual([ldl]);
  expect(chartsForOrgan("sternum", [ldl, calcium], first!.chartData)).toEqual([calcium]);
  expect(chartsForOrgan("bloodvasculature", [ldl], second!.chartData)).toEqual([]);
});

test("uses guide groups for gut markers and wearables, skipping missing atlas groups", () => {
  const gut = chart(
    "38445-3",
    "Calprotectin",
    first!.selection.day,
    LOINC_SYSTEM,
    "ug/g",
  );
  expect(organsForChart(gut)).toEqual(["smallintestine", "largeintestine", "colon"]);
  expect(organForChart(gut, new Set(["largeintestine"]))).toBe("largeintestine");
  expect(organForChart(gut, new Set(["heart"]))).toBeUndefined();
  expect(organsForChart(chart("2160-0", "Creatinine", first!.selection.day))).toEqual([]);
  for (const [measure, groups] of [
    [MEASURES.hrvRmssd, ["allenbrain", "brain", "heart"]],
    [MEASURES.oxygenSaturation, ["lung"]],
    [MEASURES.respiratoryRate, ["lung", "trachea"]],
    [MEASURES.steps, []],
  ] as const) {
    const reading = chart(
      measure.code!,
      measure.display,
      first!.selection.day,
      measure.codeSystem!,
      measure.unit,
    );
    expect(organsForChart(reading)).toEqual(groups);
  }
});

test("brain selection includes sleep on days with stage readings", () => {
  const day = yourDayReplayFixtures().find(({ chartData }) =>
    chartData.day.events.some(({ kind, stages }) => kind === "sleep" && stages?.length),
  )!;
  const { charts } = buildPickerCatalog([day.chartData.day], undefined, [], {
    sleepChart: true,
  });
  expect(chartsForOrgan("brain", charts, day.chartData).map(({ id }) => id)).toContain(
    "sleep",
  );
  // The same list from the whole brain (`allenbrain`) as from the chiasm (`brain`).
  expect(chartsForOrgan("allenbrain", charts, day.chartData)).toEqual(
    chartsForOrgan("brain", charts, day.chartData),
  );
});

test("HRA's two brain groups are one organ named Brain, never Allen brain", () => {
  // A click on the whole brain, on the optic chiasm, and Sleep's Show anatomy.
  for (const [group, label] of [
    ["allenbrain", "Allen brain"],
    ["brain", "Brain"],
    ["allenbrain", undefined],
  ] as const)
    expect(yourDayOrgan(group, label)).toEqual({ id: "allenbrain", label: "Brain" });
  expect(organGroups("allenbrain")).toEqual(["allenbrain", "brain"]);
  expect(mapsToOrgan(["brain"], "allenbrain")).toBe(true);
});

test("other organs keep the app's names, the rest their own group and label", () => {
  expect(yourDayOrgan("lung", "Lung")).toEqual({ id: "lung", label: "Lungs" });
  expect(yourDayOrgan("bloodvasculature")).toEqual({
    id: "bloodvasculature",
    label: "Blood vessels",
  });
  expect(yourDayOrgan("smallintestine", "Small intestine")).toEqual({
    id: "smallintestine",
    label: "Small intestine",
  });
  expect(organGroups("spleen")).toEqual(["spleen"]);
  expect(mapsToOrgan(undefined, "spleen")).toBe(false);
});

test("the organ view hides only mapped charts without readings that day", () => {
  const alt = chart("1742-6", "ALT", first!.selection.day);
  const ast = chart("1920-8", "AST", second!.selection.day);
  const ggt = chart("2324-2", "GGT", first!.selection.day);
  expect(chartsForOrgan("liver", [alt, ast, ggt], first!.chartData)).toEqual([alt, ggt]);
  expect(chartsForOrgan("liver", [alt, ast, ggt], second!.chartData)).toEqual([ast]);
  expect(chartsForOrgan("liver", [alt, ast, ggt], null)).toEqual([]);
});
