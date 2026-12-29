import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { InsightCard } from "@/infrastructure/charts/kit";

import { ReplayProvider } from "../replay/replay-provider";
import { ChartPulse, ChartPulseScope } from "./chart-pulse";

const selection = { subject_ref: "demo", day: "2026-10-01", time_zone: "UTC" };
const midnight = Date.parse("2026-10-01T00:00:00Z");

test("a replay that is not running holds its card's dot still, and only that card's", () => {
  const card = (id: string) =>
    renderToStaticMarkup(
      <ReplayProvider
        selection={selection}
        glowCueLists={[
          {
            chartId: "sleep",
            selection,
            cues: [
              {
                startMs: midnight,
                endMs: midnight + 60_000,
                color: "#123456",
                intensity: 1,
              },
            ],
          },
        ]}
      >
        <ChartPulseScope cardCharts={new Map()}>
          <ChartPulse id={id}>
            <InsightCard category="sleep" label={id} sentence="A sentence." />
          </ChartPulse>
        </ChartPulseScope>
      </ReplayProvider>,
    );
  expect(card("sleep")).toContain('data-pulse="still"');
  expect(card("sleep")).not.toContain("animate-ping");
  expect(card("steps")).not.toContain("data-pulse");
});
