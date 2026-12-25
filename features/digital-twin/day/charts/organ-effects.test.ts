import { expect, test } from "bun:test";

import { MEASURES } from "@/packages/personal-data/wearable-measure-codes";
import { LOINC_SYSTEM } from "@/packages/query-tools/imported-ports";
import { DEMO_REFERENCE_DAY } from "@/packages/query-tools/replay/demo-days";
import { localDayBounds } from "@/packages/query-tools/replay/local-time";

import { yourDayReplayFixtures } from "../data/your-day-replay-demo";
import {
  chartOrganCues,
  gaugeLevel,
  ORGAN_EFFECT_COLOR,
  organEffectPlan,
  RANGE_SHOW_MS,
  SHOW_MS,
  VESSEL_GROUP,
} from "./organ-effects";
import { observationCharts, type DayObservation } from "./your-day-observations";

const reference = yourDayReplayFixtures([DEMO_REFERENCE_DAY])[0]!;
const data = reference.chartData;
const charts = observationCharts(reference.observations ?? []);
const chart = (label: string) => {
  const found = charts.find((one) => one.label === label);
  if (!found) throw new Error(`No demo chart ${label}`);
  return found;
};
const adult = { population: { ageYears: 34 } };

test("every effect follows the chart's own mapping, as in the review table", () => {
  const main = (label: string) => organEffectPlan(chart(label))?.main ?? null;
  expect(main("ALT")).toBe("gauge");
  expect(main("GGT")).toBe("gauge");
  expect(main("Calprotectin")).toBe("gauge");
  expect(main("Total protein")).toBe("sweep");
  expect(main("SHBG")).toBe("sweep");
  expect(main("Sodium")).toBe("sweep");
  expect(main("Potassium")).toBe("sweep");
  for (const lipid of ["Total cholesterol", "HDL cholesterol", "Triglycerides", "Lp(a)"])
    expect(main(lipid)).toBe("wave");
  // Already animated (vessel particles) or no single body location: nothing more.
  expect(organEffectPlan(chart("LDL cholesterol"))).toBeNull();
  expect(organEffectPlan(chart("C-reactive protein"))).toBeNull();
  expect(organEffectPlan(chart("Ferritin"))).toBeNull();
});

test("the organs come from region-anatomy: GGT on liver and gallbladder, lipids on the vessels", () => {
  expect(organEffectPlan(chart("GGT"))?.groups).toEqual(
    expect.arrayContaining(["liver", "gallbladder"]),
  );
  expect(organEffectPlan(chart("Total cholesterol"))?.groups).toEqual(
    expect.arrayContaining([VESSEL_GROUP, "liver"]),
  );
  expect(organEffectPlan(chart("Sodium"))?.workGroups).toEqual(["kidney"]);
});

const row = (code: string, unit: string, value: number, at: string): DayObservation => ({
  id: `${code}:${at}`,
  sourceId: "lab",
  source: "Synthetic lab",
  provenance: "imported",
  codeSystem: LOINC_SYSTEM,
  code,
  label: code,
  unit,
  day: at.slice(0, 10),
  at,
  value,
  timing: "observation",
  interval_min: 0,
});

test("bones, D12 markers and wearable vitals with their own effects ask for nothing", () => {
  const [calcium, creatinine, heart] = observationCharts([
    row("17861-6", "mg/dL", 9.5, "2026-10-27T08:00:00Z"),
    row("2160-0", "mg/dL", 0.9, "2026-10-27T08:00:00Z"),
    { ...row(MEASURES.heartRate.code!, "/min", 60, "2026-10-27T08:00:00Z") },
  ]);
  expect(organEffectPlan(calcium!)).toBeNull();
  expect(organEffectPlan(creatinine!)).toBeNull();
  expect(organEffectPlan(heart!)).toBeNull();
});

test("SpO₂ sweeps the lungs and sends a wavefront from the heart, at one brightness", () => {
  const [spo2] = observationCharts([
    row(MEASURES.oxygenSaturation.code!, "%", 96, `${DEMO_REFERENCE_DAY}T09:00:00Z`),
  ]);
  const cues = chartOrganCues(spo2!, data);
  expect(cues.map(({ effect }) => effect)).toEqual(["sweep", "wave"]);
  // Lower than other sweeps, so the lungs keep their shape; the wave a little below.
  expect(cues[0]).toMatchObject({ groups: ["lung"], intensity: 0.12 });
  expect(cues[1]?.intensity).toBe(0.4);
  // The reading is said in words, not drawn as brightness.
  expect(cues[0]?.label).toContain("96");
  const [low] = observationCharts([
    row(MEASURES.oxygenSaturation.code!, "%", 88, `${DEMO_REFERENCE_DAY}T09:00:00Z`),
  ]);
  expect(chartOrganCues(low!, data).map(({ intensity }) => intensity)).toEqual([
    0.12, 0.4,
  ]);
  expect(cues[1]).toMatchObject({
    from: "heart",
    direction: "out",
    groups: [VESSEL_GROUP],
  });
  expect(cues.some(({ effect }) => effect === "ripple")).toBe(false);
});

test("a lab rings once at its sample time and shows its effect for an hour, then not", () => {
  const at = Date.parse(chart("Sodium").observations![0]!.at);
  const cues = chartOrganCues(chart("Sodium"), data, adult);
  expect(cues).toContainEqual(
    expect.objectContaining({ effect: "sweep", startMs: at, endMs: at + SHOW_MS }),
  );
  expect(cues).toContainEqual(
    expect.objectContaining({
      effect: "ripple",
      startMs: at,
      at,
      groups: ["kidney", "renalpelvis"],
    }),
  );
  expect(cues.find(({ effect }) => effect === "sweep")?.label).toBe(
    "The role of the kidneys in filtering sodium, not where sodium is: it is held throughout the body",
  );
});

test("a sweep for a marker an organ makes says only that", () => {
  const sweep = chartOrganCues(chart("Total protein"), data, adult).find(
    ({ effect }) => effect === "sweep",
  );
  expect(sweep?.label).toBe("The liver making most of the total protein");
});

test("the gauge needs a position: no range, or a range that needs an unknown fact, gives none", () => {
  const onlyRipple = (label: string, context = {}) =>
    chartOrganCues(chart(label), data, context).map(({ effect }) => effect);
  // AST has no Anchor range; GGT's ranges depend on sex, which the demo does not hold.
  expect(onlyRipple("AST", adult)).toEqual(["ripple"]);
  expect(onlyRipple("GGT", adult)).toEqual(["ripple"]);
  // Calprotectin's range is for any adult: ≤ 50 µg/g.
  const gauge = chartOrganCues(chart("Calprotectin"), data).find(
    ({ effect }) => effect === "gauge",
  );
  expect(gauge).toMatchObject({ color: ORGAN_EFFECT_COLOR.gauge, high: 0.7 });
  expect(gauge?.low).toBeUndefined();
  expect(gauge?.level).toBeCloseTo((0.7 * 30) / 50);
  expect(gauge?.label).toContain("within the published range");
});

test("lipid wavefronts run from the liver, and HDL back to it, at one brightness", () => {
  const wave = (label: string, context = {}) =>
    chartOrganCues(chart(label), data, context).find(({ effect }) => effect === "wave");
  expect(wave("Total cholesterol", adult)).toMatchObject({
    from: "liver",
    direction: "out",
    intensity: 0.7,
  });
  expect(wave("HDL cholesterol")).toMatchObject({ from: "liver", direction: "in" });
  // With no published range (Lp(a)), or a range needing an unknown fact, the same.
  expect(wave("Lp(a)")?.intensity).toBe(0.7);
  expect(wave("Total cholesterol")?.intensity).toBe(0.7);
});

test("over a range, only a result from late the day before shows, for the rest of its time", () => {
  const { start } = localDayBounds(data.day.day, data.day.time_zone);
  const late = new Date(start.getTime() - 20 * 60_000).toISOString();
  const morning = new Date(start.getTime() - 10 * 3_600_000).toISOString();
  const [lateSodium] = observationCharts([
    { ...row("2951-2", "mmol/L", 139, late), day: "2026-10-26" },
  ]);
  const [morningSodium] = observationCharts([
    { ...row("2951-2", "mmol/L", 139, morning), day: "2026-10-26" },
  ]);
  expect(chartOrganCues(lateSodium!, data)).toEqual([]);
  expect(chartOrganCues(lateSodium!, data, { carry: true })).toEqual([
    expect.objectContaining({
      effect: "sweep",
      startMs: start.getTime(),
      endMs: Date.parse(late) + RANGE_SHOW_MS,
    }),
  ]);
  // Its time long over before the day began: nothing persists.
  expect(chartOrganCues(morningSodium!, data, { carry: true })).toEqual([]);
});

test("a result shows for an hour on a day and three hours over a range", () => {
  const noon = `${DEMO_REFERENCE_DAY}T11:00:00Z`;
  const [sodium] = observationCharts([row("2951-2", "mmol/L", 140, noon)]);
  const sweep = (carry: boolean) =>
    chartOrganCues(sodium!, data, { carry }).find(({ effect }) => effect === "sweep");
  expect(sweep(false)?.endMs).toBe(Date.parse(noon) + SHOW_MS);
  expect(sweep(true)?.endMs).toBe(Date.parse(noon) + RANGE_SHOW_MS);
  expect(RANGE_SHOW_MS).toBe(3 * 3_600_000);
});

test("a later result within the hour ends the earlier one's effect", () => {
  const morning = `${DEMO_REFERENCE_DAY}T06:00:00Z`;
  const soon = `${DEMO_REFERENCE_DAY}T06:20:00Z`;
  const noon = `${DEMO_REFERENCE_DAY}T11:00:00Z`;
  const [sodium] = observationCharts([
    row("2951-2", "mmol/L", 139, morning),
    row("2951-2", "mmol/L", 141, soon),
    row("2951-2", "mmol/L", 140, noon),
  ]);
  const sweeps = chartOrganCues(sodium!, data).filter(({ effect }) => effect === "sweep");
  expect(sweeps.map(({ startMs, endMs }) => [startMs, endMs])).toEqual([
    [Date.parse(morning), Date.parse(soon)],
    [Date.parse(soon), Date.parse(soon) + SHOW_MS],
    [Date.parse(noon), Date.parse(noon) + SHOW_MS],
  ]);
});

test("the gauge places the limits at 30 % and 70 % of the organ", () => {
  const interval = { low: 135, high: 145 } as const;
  const level = (value: number) =>
    gaugeLevel(value, { ...interval } as Parameters<typeof gaugeLevel>[1])?.level;
  expect(level(135)).toBeCloseTo(0.3);
  expect(level(140)).toBeCloseTo(0.5);
  expect(level(145)).toBeCloseTo(0.7);
  expect(level(1000)).toBe(0.97);
});
