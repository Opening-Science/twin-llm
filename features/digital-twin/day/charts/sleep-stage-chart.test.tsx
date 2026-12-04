import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { localDayBounds } from "@/packages/query-tools/replay/local-time";

import { createActiveGlowSelector } from "../../replay/replay-glow-cues";
import { yourDayReplayFixtures } from "../data/your-day-replay-demo";
import { YourDayLayout } from "../your-day-layout";
import {
  SLEEP_STAGE_CHART_ID,
  sleepPeriodsForDay,
  sleepStageChart,
  sleepStagesForDay,
} from "./sleep-stage-chart";
import { buildPickerCatalog } from "./your-day-picker-catalog";

const demoDays = yourDayReplayFixtures();
const { chartData, selection, events } = demoDays.find(
  ({ selection }) => selection.day === "2026-10-27",
)!;

test("the normal demo picker offers one Sleep chart when stages exist", () => {
  const { entries } = buildPickerCatalog(demoDays.map(({ chartData }) => chartData.day));
  expect(entries.filter(({ id }) => id === SLEEP_STAGE_CHART_ID)).toMatchObject([
    { chartId: SLEEP_STAGE_CHART_ID, label: "Sleep" },
  ]);
  const unstaged = {
    ...chartData.day,
    events: chartData.day.events.map((event) => ({ ...event, sleep_stages: undefined })),
  };
  expect(
    buildPickerCatalog([unstaged]).entries.find(({ id }) => id === "sleep"),
  ).toMatchObject({ chartId: null });
});

test("selecting Sleep shows one interactive hypnogram without a separate stage list", () => {
  const html = renderToStaticMarkup(
    <YourDayLayout
      initialDate={selection.day}
      demoDays={demoDays}
      demoIdentity={selection}
      initialChartIds={[SLEEP_STAGE_CHART_ID]}
    />,
  );
  expect(html.match(/aria-label="Remove Sleep chart"/g)).toHaveLength(1);
  expect(html).toMatch(/<article[^>]*aria-label="Sleep"[^>]*gap-2 p-4/);
  const card = html.match(/<article aria-label="Sleep".*?<\/article>/)?.[0];
  expect(card).toBeDefined();
  expect(card).not.toContain("<ul");
  expect(card).toContain('tabindex="0" aria-label="Sleep stages"');
  expect(card).toContain('data-focus-index="0"');
  expect(card).not.toMatch(/<path[^>]*class="stroke-muted-foreground"/);
  expect(card).toContain('aria-label="Sleep period"');
  expect(card).toContain(">06:30</text>");
  expect(card).not.toContain(">24:00</text>");
  expect(html).toContain("Synthetic sleep stages");
  expect(html).toContain('data-replay-cursor=""');
  expect(html).toContain('class="fill-stage-deep"');
  for (const color of ["#728EC7", "#3550E0", "#C49BFF"]) {
    expect(card).toContain(`fill:${color}`);
  }
  expect([
    ...new Set(sleepStagesForDay(chartData.day).map(({ stage }) => stage)),
  ]).toEqual(["light", "rem", "deep", "awake"]);
});

test("sleep periods preserve session boundaries and clip to the selected day", () => {
  const periods = sleepPeriodsForDay(chartData.day);
  const { start, end } = localDayBounds(selection.day, selection.time_zone);
  expect(periods.map(({ startMs, endMs }) => [startMs, endMs])).toEqual(
    events
      .filter(({ kind }) => kind === "sleep")
      .map((event) => [
        Math.max(event.start, start.getTime()),
        Math.min(event.end, end.getTime()),
      ]),
  );
  expect(periods.flatMap(({ stages }) => stages)).toEqual([
    ...sleepStagesForDay(chartData.day),
  ]);
});

test("the selected Sleep card shows a kit empty state on a day without stages", () => {
  const html = renderToStaticMarkup(
    <YourDayLayout
      initialDate="2026-10-22"
      demoDays={demoDays}
      demoIdentity={selection}
      initialChartIds={[SLEEP_STAGE_CHART_ID]}
    />,
  );
  expect(html).toMatch(/<article[^>]*aria-label="Sleep"[^>]*data-state="empty"/);
  expect(html).toContain("No sleep stages for this date.");
  expect(html).not.toContain('aria-label="Seek to Deep sleep');
});

test("shared demo sleep stages are clipped at midnight and resume during the evening", () => {
  const sleep = events.find(({ kind }) => kind === "sleep")!;
  const stages = sleepStagesForDay(chartData.day).filter(
    ({ startMs }) => startMs < sleep.end,
  );
  const evening = events.find(
    ({ kind, start }) => kind === "sleep" && start > sleep.end,
  )!;
  expect(
    sleepStagesForDay(chartData.day).find(({ startMs }) => startMs > sleep.end)?.startMs,
  ).toBe(evening.start);
  const session = chartData.day.events.find(({ id }) => id === "sleep-night-before")!;
  expect(session.sleep_stages?.[0]?.from).toBe(session.from);
  expect(session.sleep_stages?.at(-1)?.to).toBe(session.to);
  const duration = ({ startMs, endMs }: (typeof stages)[number]) =>
    (endMs - startMs) / 60_000;
  expect(stages[0].startMs).toBeGreaterThanOrEqual(sleep.start);
  expect(stages.at(-1)?.endMs).toBe(sleep.end);
  for (const [index, stage] of stages.entries()) {
    expect(duration(stage)).toBeGreaterThan(0);
    if (index > 0) expect(stage.startMs).toBe(stages[index - 1].endMs);
    if (stage.stage === "awake") expect(duration(stage)).toBe(5);
  }
  const deep = stages.filter(({ stage }) => stage === "deep");
  const rem = stages.filter(({ stage }) => stage === "rem");
  expect(duration(deep[0])).toBeGreaterThan(duration(deep[1]));
  expect(rem.at(-1)!.startMs).toBeGreaterThan(deep.at(-1)!.endMs);
  expect(duration(rem.at(-1)!)).toBeGreaterThan(duration(rem[0]));
});

test("chart cues change at the stage boundaries and clear while awake", () => {
  const stages = sleepStagesForDay(chartData.day);
  const light = stages[0];
  const deep = stages.find(({ stage }) => stage === "deep")!;
  const awake = stages.find(({ stage }) => stage === "awake")!;
  const rem = stages.find(({ stage }) => stage === "rem")!;
  const active = createActiveGlowSelector(sleepStageChart([]).glowCues(chartData));
  expect(active(light.startMs)).toMatchObject([{ color: "#728EC7", intensity: 0.4 }]);
  expect(active(light.startMs)[0].system).toBeUndefined();
  expect(active(deep.startMs)).toMatchObject([{ color: "#3550E0", intensity: 0.9 }]);
  expect(active(deep.startMs)[0].system).toBeUndefined();
  expect(active(awake.startMs)).toEqual([]);
  expect(active(rem.startMs)).toMatchObject([{ color: "#C49BFF", system: "nervous" }]);
  expect(active(rem.endMs)).toMatchObject([{ color: "#728EC7" }]);
  expect(active(stages.at(-1)!.endMs)).toEqual([]);
});
