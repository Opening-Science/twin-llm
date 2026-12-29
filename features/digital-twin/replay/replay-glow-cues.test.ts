import { expect, spyOn, test } from "bun:test";

import {
  type ChartGlowCueList,
  createActiveGlowSelector,
  normalizeGlowCues,
} from "./replay-glow-cues";

const selection = { subject_ref: "demo", day: "2026-10-01", time_zone: "UTC" };
const whole = { startMs: 100, endMs: 200, color: "#123456", intensity: 0.4 };
const focused = {
  startMs: 150,
  endMs: 225,
  color: "#654321",
  intensity: 0.8,
  system: "nervous",
} as const;
const lists: readonly ChartGlowCueList[] = [
  { chartId: "first", selection, cues: [whole] },
  { chartId: "second", selection, cues: [focused] },
];

test("resolves ordered half-open intervals on forward and backward seeks", () => {
  const active = createActiveGlowSelector(normalizeGlowCues(lists, selection));
  expect(active(99)).toEqual([]);
  expect(active(100)).toEqual([whole]);
  const both = active(150);
  expect(both).toEqual([whole, focused]);
  expect(active(199)).toBe(both);
  expect(active(200)).toEqual([focused]);
  expect(active(225)).toEqual([]);
  expect(active(175)).toEqual(both);
});

test("removing a chart or changing replay selection drops its cues", () => {
  expect(normalizeGlowCues(lists.slice(1), selection)).toEqual([focused]);
  expect(normalizeGlowCues(lists, { ...selection, day: "2026-10-02" })).toEqual([]);
  expect(normalizeGlowCues(lists, { ...selection, time_zone: "Europe/Berlin" })).toEqual(
    [],
  );
  expect(normalizeGlowCues(lists, { ...selection, subject_ref: "different" })).toEqual(
    [],
  );
});

test("reports invalid cues and silently treats valid zero intensity as off", () => {
  const warn = spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    const cues = [
      { ...whole, color: "red" },
      { ...whole, intensity: NaN },
      { ...whole, intensity: -0.5 },
      { ...whole, intensity: 1.1 },
      { ...whole, endMs: whole.startMs },
      { ...whole, startMs: Infinity },
      // Groups narrow a system: they need one, and at least one group.
      { ...whole, groups: ["allenbrain"] },
      { ...focused, groups: [] },
      { ...whole, intensity: 0 },
      whole,
      { ...focused, groups: ["allenbrain"] },
    ];
    expect(normalizeGlowCues([{ chartId: "first", selection, cues }], selection)).toEqual(
      [whole, { ...focused, groups: ["allenbrain"] }],
    );
    expect(warn).toHaveBeenCalledTimes(8);
  } finally {
    warn.mockRestore();
  }
});
