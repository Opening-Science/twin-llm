import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { YOUR_DAY_COPY } from "../../twin-page-copy";
import { type YourDayChartId } from "../charts/your-day-charts";
import { PersonalRangeBoard } from "./personal-range-board";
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
