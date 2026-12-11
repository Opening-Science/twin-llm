import { expect, test } from "bun:test";

import {
  dayChartIds,
  DEFAULT_YOUR_DAY_CHARTS,
  type YourDayChartId,
} from "./your-day-charts";

const ids = (...names: string[]) =>
  names.map((name) => `observations:${name}` as YourDayChartId);

test("until a pick, each day opens on its own first charts", () => {
  const many = ids("a", "b", "c", "d", "e", "f", "g");
  expect(dayChartIds(null, many)).toEqual(many.slice(0, DEFAULT_YOUR_DAY_CHARTS));
  // A day with no readings, then one with some: the second is not left empty.
  expect(dayChartIds(null, [])).toEqual([]);
  expect(dayChartIds(null, ids("x", "y"))).toEqual(ids("x", "y"));
});

test("after a pick, a day shows the picks it has, in the order picked", () => {
  const picked = ids("b", "z", "a");
  expect(dayChartIds(picked, ids("a", "b", "c"))).toEqual(ids("b", "a"));
  expect(dayChartIds(picked, ids("z"))).toEqual(ids("z"));
  expect(dayChartIds([], ids("a"))).toEqual([]);
});
