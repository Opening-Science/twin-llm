import { expect, spyOn, test } from "bun:test";

import {
  type ChartOrganCueList,
  createActiveOrganSelector,
  normalizeOrganCues,
  organCueSets,
  type ReplayOrganCue,
} from "./replay-organ-cues";

const selection = { subject_ref: "demo", day: "2026-10-01", time_zone: "UTC" };
const gauge: ReplayOrganCue = {
  startMs: 100,
  endMs: 300,
  effect: "gauge",
  groups: ["liver"],
  color: "#F2D49B",
  intensity: 1,
  level: 0.4,
  high: 0.7,
  label: "ALT",
};
const ripple: ReplayOrganCue = {
  startMs: 100,
  endMs: 130,
  at: 100,
  effect: "ripple",
  groups: ["liver"],
  color: "#E6D6FF",
  intensity: 1,
  label: "ALT",
};
const lists: readonly ChartOrganCueList[] = [
  { chartId: "alt", selection, cues: [gauge, ripple] },
];

test("a chart's cues hold over their intervals and leave with the chart", () => {
  const active = createActiveOrganSelector(normalizeOrganCues(lists, selection));
  expect(active(99)).toEqual([]);
  expect(active(100)).toEqual([gauge, ripple]);
  expect(active(150)).toEqual([gauge]);
  expect(active(300)).toEqual([]);
  // Removing the chart removes its effects; another day drops them too.
  expect(normalizeOrganCues([], selection)).toEqual([]);
  expect(normalizeOrganCues(lists, { ...selection, day: "2026-10-02" })).toEqual([]);
});

test("malformed cues are dropped with a warning", () => {
  const warn = spyOn(console, "warn").mockImplementation(() => undefined);
  const bad: ReplayOrganCue[] = [
    { ...gauge, level: undefined },
    { ...gauge, groups: [] },
    { ...gauge, color: "red" },
    { ...gauge, intensity: 2 },
    { ...gauge, startMs: 300 },
    { ...gauge, effect: "wave" },
    { ...gauge, effect: "nope" as ReplayOrganCue["effect"] },
  ];
  expect(
    normalizeOrganCues([{ chartId: "bad", selection, cues: bad }], selection),
  ).toEqual([]);
  expect(warn).toHaveBeenCalledTimes(bad.length);
  warn.mockRestore();
});

test("the sets hold what shows at every start, in the cues' own order", () => {
  const cue = (label: string, startMs: number, endMs: number) => ({
    ...gauge,
    label,
    startMs,
    endMs,
  });
  const names = (cues: readonly ReplayOrganCue[]) =>
    organCueSets(cues).map((set) => set.map(({ label }) => label).join(""));
  expect(names([])).toEqual([]);
  // Not in time order: B starts first; A joins; C starts as B ends; D is alone.
  const cues = [cue("A", 20, 60), cue("B", 10, 30), cue("C", 30, 50), cue("D", 90, 99)];
  expect(names(cues)).toEqual(["B", "AB", "AC", "D"]);
  // The same as asking the replay at each start.
  const active = createActiveOrganSelector(cues);
  expect(organCueSets(cues)).toEqual([10, 20, 30, 90].map((at) => [...active(at)]));
});
