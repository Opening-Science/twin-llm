import { expect, test } from "bun:test";

import {
  DEMO_PERSON_A,
  DEMO_TEN_DAYS,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";

import { demoRangeTimeline, yourDayReplayFixtures } from "./your-day-replay-demo";

test("a demo range's whole timeline comes with the page, the same events as each day's replay", () => {
  const recorded = demoReplayDays(DEMO_PERSON_A).map(({ day }) => day);
  // Longer than the ten days the page always sends, so most days would load only as play nears them.
  expect(recorded.length).toBeGreaterThan(DEMO_TEN_DAYS.length);
  const timeline = demoRangeTimeline([...recorded, "2020-01-01"]);
  expect(Object.keys(timeline).sort()).toEqual([...recorded].sort());
  for (const replay of yourDayReplayFixtures(recorded)) {
    expect(timeline[replay.selection.day]).toEqual(replay.events);
  }
});
