import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { YOUR_DAY_COPY } from "../../twin-page-copy";
import { type YourDayChartId } from "../charts/your-day-charts";
import { PersonalRangeBoard } from "./personal-range-board";
import { pickBucket } from "./range-metric-card";
import { type RangeMetric } from "./range-metrics";

const days = ["2026-10-24", "2026-10-25"];
const metric: RangeMetric = {
  id: "resting_heart_rate" as YourDayChartId,
  label: "Resting heart rate",
  unit: "bpm",
  source: "Oura",
  aggregation: "last",
  provenance: "measured",
  system: "cardiovascular",
  values: [58, 60],
  organs: ["heart"],
};
const summary = { days, metrics: [metric], importedThrough: null, connected: [] };
const board = (props: Partial<Parameters<typeof PersonalRangeBoard>[0]>) =>
  renderToStaticMarkup(
    <PersonalRangeBoard
      days={days}
      summary={summary}
      currentDay={days[0]!}
      onPickDay={() => {}}
      chartIds={[metric.id]}
      {...props}
    />,
  );

test("a range card offers its extra action before remove", () => {
  const html = board({
    onRemove: () => {},
    cardAction: ({ label }) => <button type="button">Show {label}</button>,
  });
  const show = html.indexOf("Show Resting heart rate");
  const remove = html.indexOf(YOUR_DAY_COPY.chart.remove(metric.label));
  expect(show).toBeGreaterThan(-1);
  expect(remove).toBeGreaterThan(show);
});

test("without onRemove, as while an organ is selected, a range card cannot be removed", () => {
  expect(board({})).not.toContain(YOUR_DAY_COPY.chart.remove(metric.label));
});

test("no cards shown says the given text in their place", () => {
  expect(board({ chartIds: [], emptyText: "Nothing for this organ" })).toContain(
    "Nothing for this organ",
  );
});

test("a range card's bars are a picker that moves the replay, and say so", () => {
  const html = board({});
  expect(html).toContain("cursor-pointer");
  expect(html).toContain(YOUR_DAY_COPY.range.barHint.replaceAll("'", "&#x27;"));
});

test("a bar's pick moves the replay to its day, a week's bar to its first day", () => {
  const picked: string[] = [];
  const pick = pickBucket([{ first: "2026-10-19" }, { first: "2026-10-26" }], (day) =>
    picked.push(day),
  )!;
  pick(1);
  pick(0);
  pick(5);
  expect(picked).toEqual(["2026-10-26", "2026-10-19"]);
  expect(pickBucket([{ first: "2026-10-19" }], undefined)).toBeUndefined();
});

test("a day's bar moves the replay to its reading's time; a week's bar or a day without one, to the day", () => {
  const picked: (readonly [string, string | undefined])[] = [];
  const onPick = (day: string, at?: string) => picked.push([day, at]);
  const days = [
    { first: "2026-10-26", indexes: [0] },
    { first: "2026-10-27", indexes: [1] },
  ];
  const pick = pickBucket(days, onPick, [null, "2026-10-27T07:40:00.000Z"])!;
  pick(1);
  pick(0);
  pickBucket([{ first: "2026-10-19", indexes: [0, 1, 2, 3, 4, 5, 6] }], onPick, [
    "2026-10-19T07:40:00.000Z",
  ])!(0);
  expect(picked).toEqual([
    ["2026-10-27", "2026-10-27T07:40:00.000Z"],
    ["2026-10-26", undefined],
    ["2026-10-19", undefined],
  ]);
});

test("a range card takes its single-day chart's colour, never a guess from its unit", () => {
  const card = (one: Partial<RangeMetric>) => {
    const m = { ...metric, ...one } as RangeMetric;
    return renderToStaticMarkup(
      <PersonalRangeBoard
        days={days}
        summary={{ ...summary, metrics: [m] }}
        currentDay={days[0]!}
        onPickDay={() => {}}
        chartIds={[m.id]}
      />,
    );
  };
  // Glucose over a range: ochre, as on a single day.
  const glucose = card({
    id: "observations:range:glucose" as YourDayChartId,
    label: "Glucose",
    unit: "mmol/L",
    category: "glucose",
  });
  expect(glucose).toContain("text-chart-2");
  expect(glucose).not.toContain("text-area-heart");
  // A breathing rate in /min is teal, not heart red.
  const breathing = card({
    id: "observations:range:breathing" as YourDayChartId,
    label: "Respiratory rate",
    unit: "/min",
    category: "vitals",
  });
  expect(breathing).toContain("text-chart-1");
  expect(breathing).not.toContain("text-area-heart");
  // HRV: heart red.
  const hrv = card({
    id: "observations:range:hrv" as YourDayChartId,
    label: "Heart rate variability (SDNN)",
    unit: "ms",
    category: "hrv",
  });
  expect(hrv).toContain("text-area-heart");
  // The demo's resting heart rate with no category given: red, by its id.
  expect(card({})).toContain("text-area-heart");
});
