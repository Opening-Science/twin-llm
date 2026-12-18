import { expect, test } from "bun:test";

import { createAnimatingChartSelector, NO_ANIMATING_CHARTS } from "./replay-chart-pulses";
import { type ReplayOrganCue } from "./replay-organ-cues";

const selection = { subject_ref: "demo", day: "2026-10-01", time_zone: "UTC" };
const other = { ...selection, day: "2026-10-02" };
const gauge: ReplayOrganCue = {
  startMs: 100,
  endMs: 300,
  effect: "gauge",
  groups: ["liver"],
  color: "#F2D49B",
  intensity: 1,
  level: 0.4,
  label: "ALT",
};
const glow = { startMs: 200, endMs: 400, color: "#123456", intensity: 0.4 };

test("a chart animates while any of its glow or organ cues holds", () => {
  const charts = createAnimatingChartSelector(
    [{ chartId: "sleep", selection, cues: [glow] }],
    [{ chartId: "alt", selection, cues: [gauge] }],
    selection,
  );
  expect(charts(50)).toBe(NO_ANIMATING_CHARTS);
  expect([...charts(150)]).toEqual(["alt"]);
  expect([...charts(250)].sort()).toEqual(["alt", "sleep"]);
  expect([...charts(350)]).toEqual(["sleep"]);
  expect(charts(400)).toBe(NO_ANIMATING_CHARTS);
});

test("the set keeps its identity while the same charts animate", () => {
  const charts = createAnimatingChartSelector(
    [],
    [
      {
        chartId: "alt",
        selection,
        cues: [gauge, { ...gauge, startMs: 300, endMs: 500 }],
      },
    ],
    selection,
  );
  const first = charts(150);
  expect(charts(299)).toBe(first);
  // A new cue of the same chart starts: still the same charts, the same set.
  expect(charts(320)).toBe(first);
});

test("another day's, a silent or a malformed cue animates nothing", () => {
  const charts = createAnimatingChartSelector(
    [{ chartId: "sleep", selection: other, cues: [glow] }],
    [
      { chartId: "alt", selection, cues: [{ ...gauge, intensity: 0 }] },
      { chartId: "ggt", selection, cues: [{ ...gauge, groups: [] }] },
    ],
    selection,
  );
  expect(charts(250)).toBe(NO_ANIMATING_CHARTS);
});
