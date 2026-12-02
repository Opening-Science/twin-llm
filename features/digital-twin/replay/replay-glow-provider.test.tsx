import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { type ChartGlowCueList } from "./replay-glow-cues";
import { ReplayProvider, useReplayGlowCues } from "./replay-provider";

const selection = { subject_ref: "demo", day: "2026-10-01", time_zone: "UTC" };
const midnight = Date.parse("2026-10-01T00:00:00Z");
const cueLists: readonly ChartGlowCueList[] = [
  {
    chartId: "test-chart",
    selection,
    cues: [
      { startMs: midnight, endMs: midnight + 60_000, color: "#123456", intensity: 1 },
    ],
  },
];

function ActiveColors() {
  const cues = useReplayGlowCues();
  return <output>{cues.map(({ color }) => color).join(",") || "off"}</output>;
}

test("the upper provider exposes only selected-day cues at the initial replay cursor", () => {
  const render = (day: string, lists?: readonly ChartGlowCueList[]) =>
    renderToStaticMarkup(
      <ReplayProvider selection={{ ...selection, day }} glowCueLists={lists}>
        <ActiveColors />
      </ReplayProvider>,
    );
  expect(render(selection.day, cueLists)).toBe("<output>#123456</output>");
  expect(render(selection.day)).toBe("<output>off</output>");
  expect(render("2026-10-02", cueLists)).toBe("<output>off</output>");
});
