import { expect, test } from "bun:test";

import { LOINC_SYSTEM } from "@/packages/query-tools/imported-ports";

import { discoverYourDayCharts } from "../charts/your-day-charts";
import { observationCharts, type DayObservation } from "../charts/your-day-observations";
import { observationParticleSource } from "../charts/your-day-particle-sources";
import { yourDayReplayFixtures } from "../data/your-day-replay-demo";
import {
  labParticleReadings,
  particleSourceOptions,
  replayParticleReading,
  retainParticleSources,
  selectedParticleSource,
} from "./your-day-particle-model";
import { vitalSeriesForChart } from "./your-day-vitals";

const start = "2026-10-27";
const row: DayObservation = {
  id: "ldl-1",
  sourceId: "lab-1",
  source: "Synthetic lab",
  provenance: "imported",
  codeSystem: null,
  code: null,
  label: "LDL",
  unit: "g/L",
  day: start,
  at: `${start}T09:00:00Z`,
  value: 1.5,
  timing: "observation",
  interval_min: 0,
};

test("exact uncoded lab labels and recognized LOINC require supported units", () => {
  expect(observationParticleSource(row)).toMatchObject({
    kind: "ldl",
    scaleToDisplayUnit: 100,
    style: { shape: "diamond" },
  });
  expect(observationParticleSource({ ...row, label: "LDL/HDL ratio" })).toBeUndefined();
  expect(observationParticleSource({ ...row, unit: "%" })).toBeUndefined();
  expect(
    observationParticleSource({ ...row, code: "unknown", codeSystem: LOINC_SYSTEM }),
  ).toBeUndefined();
  expect(
    observationParticleSource({
      ...row,
      label: "lab result",
      unit: "ug/mL",
      code: "30522-7",
      codeSystem: LOINC_SYSTEM,
    }),
  ).toMatchObject({
    kind: "crp",
    scaleToDisplayUnit: 1,
    style: { shape: "pentagonal-cluster" },
  });
});

test("labs use the last valid result at the cursor on the same day", () => {
  const chart = particleSourceOptions(
    observationCharts([
      row,
      { ...row, id: "ldl-2", at: `${start}T11:00:00Z`, value: -1 },
      { ...row, id: "ldl-3", at: `${start}T13:00:00Z`, value: 4 },
      { ...row, id: "ldl-4", at: `${start}T15:00:00Z`, value: 0 },
    ]),
  ).ldl[0]!;
  const readings = labParticleReadings(chart, start);
  const lookup = (time: string) =>
    replayParticleReading(chart, undefined, readings, Date.parse(`${start}T${time}:00Z`));
  expect(lookup("08:59")).toEqual({ density: 0, lab: undefined });
  expect(lookup("09:00").density).toBe(0.5);
  expect(lookup("12:00").lab?.at).toBe(row.at);
  expect(lookup("13:00").density).toBe(1);
  expect(lookup("23:59")).toMatchObject({ density: 0, lab: { value: 0 } });
  expect(labParticleReadings(chart, "2026-10-28")).toEqual([]);
});

test("equivalent LDL charts in mmol/L and mg/dL drive the same particle density", () => {
  const identity = { ...row, code: "2089-1", codeSystem: LOINC_SYSTEM };
  const charts = particleSourceOptions(
    observationCharts([
      { ...identity, id: "ldl-molar", unit: "mmol/L", value: 3 },
      { ...identity, id: "ldl-mass", unit: "mg/dL", value: 116.01 },
      { ...row, id: "ldl-uncoded", unit: "mmol/L", value: 3 },
      { ...row, id: "crp-molar", label: "CRP", unit: "mmol/L", value: 3 },
    ]),
  );
  expect(charts.ldl).toHaveLength(3);
  expect(charts.crp).toHaveLength(0);
  for (const chart of charts.ldl) {
    const readings = labParticleReadings(chart, start);
    const result = replayParticleReading(chart, undefined, readings, Date.parse(row.at));
    expect(result.density).toBeCloseTo(116.01 / 300, 10);
  }
});

test("removing the selected glucose chart does not fall back, but restoring it resumes it", () => {
  const days = yourDayReplayFixtures().map(({ chartData }) => chartData.day);
  const charts = discoverYourDayCharts(days);
  const both = particleSourceOptions(charts);
  const bloodOnly = particleSourceOptions(
    charts.filter(({ id }) => id === "blood_glucose"),
  );
  const initial = selectedParticleSource("glucose", both.glucose, {})!;
  expect(initial.id).toBe("glucose");
  const retained = retainParticleSources({}, both);
  expect(selectedParticleSource("glucose", bloodOnly.glucose, retained)).toBeUndefined();
  expect(selectedParticleSource("glucose", both.glucose, retained)?.id).toBe("glucose");
  expect(
    selectedParticleSource("glucose", bloodOnly.glucose, { glucose: "blood_glucose" })
      ?.id,
  ).toBe("blood_glucose");
  const day = days.find(({ day }) => day === start)!;
  const series = vitalSeriesForChart(initial, day, day);
  const cursor = Date.parse(series!.readings[0]!.at);
  expect(
    replayParticleReading(initial, series ?? undefined, [], cursor).density,
  ).toBeCloseTo(0.3);
  expect(replayParticleReading(initial, undefined, [], cursor).density).toBe(0);
});

test("over a range a lab's last result carries over from earlier days; on one day it does not", () => {
  const chart = {
    observations: [
      { day: "2026-10-26", at: "2026-10-26T07:40:00.000Z", value: 120 },
      { day: "2026-10-27", at: "2026-10-27T07:40:00.000Z", value: 132 },
    ],
  } as unknown as Parameters<typeof labParticleReadings>[0];
  expect(labParticleReadings(chart, "2026-10-27").map(({ value }) => value)).toEqual([
    132,
  ]);
  expect(
    labParticleReadings(chart, "2026-10-27", true).map(({ value }) => value),
  ).toEqual([120, 132]);
  expect(
    labParticleReadings(chart, "2026-10-26", true).map(({ value }) => value),
  ).toEqual([120]);
});

test("LDL and CRP leave the liver and light it; glucose keeps the authored flow", () => {
  const crp = { ...row, label: "CRP", unit: "mg/L" };
  for (const source of [observationParticleSource(row), observationParticleSource(crp)]) {
    expect(source).toMatchObject({ origin: "liver", glow: true, speed: 1.2 });
  }
  const glucose = observationParticleSource({
    ...row,
    label: "Glucose",
    unit: "mg/dL",
    code: "2345-7",
    codeSystem: LOINC_SYSTEM,
  });
  expect(glucose?.kind).toBe("glucose");
  expect(glucose && "origin" in glucose).toBe(false);
});
