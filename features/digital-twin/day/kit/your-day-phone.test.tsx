import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ReplayProvider } from "../../replay/replay-provider";
import { discoverYourDayCharts } from "../charts/your-day-charts";
import { yourDayReplayFixtures } from "../data/your-day-replay-demo";
import { YourDayPhone } from "./your-day-phone";

const fixtures = yourDayReplayFixtures();
const fixture = fixtures.find(({ selection }) => selection.day === "2026-10-27")!;
const charts = discoverYourDayCharts(fixtures.map(({ chartData }) => chartData.day));
const chartById = new Map(charts.map((chart) => [chart.id, chart]));

const phone = (chartIds: readonly string[]) =>
  renderToStaticMarkup(
    <ReplayProvider selection={fixture.selection}>
      <YourDayPhone
        today={undefined}
        kit={{}}
        days={[]}
        chartIds={chartIds}
        chartById={chartById}
        data={fixture.chartData}
        card={() => null}
        picker={null}
      />
    </ReplayProvider>,
  );

test("a phone row takes its chart's colour: glucose ochre, heart red, steps amber", () => {
  const glucose = phone(["glucose"]);
  expect(glucose).toContain("text-chart-2");
  expect(glucose).not.toContain("text-area-activity");
  expect(phone(["heart_rate"])).toContain("text-area-heart");
  expect(phone(["steps"])).toContain("text-area-activity");
});
