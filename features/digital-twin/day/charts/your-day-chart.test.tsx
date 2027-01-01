import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ReplayProvider } from "../../replay/replay-provider";
import { cardTitle, YourDayChart } from "./your-day-chart";
import { chartPresentation } from "./your-day-chart-units";
import {
  discoverYourDayCharts,
  plottedValueAt,
  type YourDayChartId,
} from "./your-day-charts";
import { observationCharts } from "./your-day-observations";
import { yourDayReplayFixtures } from "../data/your-day-replay-demo";

const fixtures = yourDayReplayFixtures();
const charts = discoverYourDayCharts(fixtures.map(({ chartData }) => chartData.day));

test("the cursor dot follows plotted segments without crossing gaps", () => {
  const segments = [
    [
      { ms: 10, value: 20 },
      { ms: 20, value: 40 },
    ],
    [{ ms: 40, value: 0 }],
  ];
  expect(plottedValueAt(segments, 9)).toBeNull();
  expect(plottedValueAt(segments, 10)).toBe(20);
  expect(plottedValueAt(segments, 15)).toBe(30);
  expect(plottedValueAt(segments, 20)).toBe(40);
  expect(plottedValueAt(segments, 30)).toBeNull();
  expect(plottedValueAt(segments, 40)).toBe(0);
  expect(plottedValueAt(segments, 41)).toBeNull();
});
const renderChart = (id: YourDayChartId, day: string) => {
  const fixture = fixtures.find(({ selection }) => selection.day === day)!;
  const chart = charts.find((chart) => chart.id === id)!;
  return renderToStaticMarkup(
    <ReplayProvider selection={fixture.selection}>
      <YourDayChart chart={chart} data={fixture.chartData} onRemove={() => {}} />
    </ReplayProvider>,
  );
};

test("plots sensor runs without bridging gaps and labels the cursor, units and provenance", () => {
  const html = renderChart("glucose", "2026-10-27");
  expect(html).toMatch(
    /<header[^>]*>.*Daily range.*mg\/dL.*Remove Sensor glucose chart.*<\/header>/,
  );
  expect(html).toMatch(
    /<div class="sr-only"><p>Synthetic data<\/p><p>measured.*Synthetic glucose sensor.*data gap.*<\/div>/,
  );
  expect(html).toMatch(/aria-valuetext="00:00 UTC\+01:00, \d+ mg\/dL"/);
  expect(html.match(/<polyline/g)).toHaveLength(2);
  expect(html).toContain("00:00 UTC+01:00");
  expect(html).toContain("23:59");
});

test("keeps the common axis on days without a glucose stream", () => {
  const html = renderChart("glucose", "2026-10-28");
  expect(html).toContain("No data");
  expect(html).toContain("Not recorded on this day.");
  expect(html).toContain("00:00 UTC+01:00");
  expect(html).not.toMatch(/Daily range|<polyline/);
});

test("plots a 25-hour date using elapsed time and local labels", () => {
  const html = renderChart("heart_rate", "2026-10-25");
  expect(html).toContain("00:00 UTC+02:00");
  expect(html).toContain("05:15");
  expect(html).toContain("11:30");
  expect(html).toContain("23:59");
});

test("applies the unit conversion to the rendered value and range", () => {
  const fixture = fixtures.find(({ selection }) => selection.day === "2026-10-27")!;
  const chart = charts.find(({ id }) => id === "heart_rate")!;
  const html = renderToStaticMarkup(
    <ReplayProvider selection={fixture.selection}>
      <YourDayChart
        chart={{ ...chart, view: chartPresentation("/h", chart.label, "sample") }}
        data={fixture.chartData}
        onRemove={() => {}}
      />
    </ReplayProvider>,
  );
  expect(html).toContain("1.0–2.9 bpm");
  expect(html).toContain('aria-valuetext="00:00 UTC+01:00, 1.0 bpm"');
});

const reading = (id: string, day: string, at: string, value: number) => ({
  id,
  sourceId: "test-lab",
  source: "Test lab",
  provenance: "entered" as const,
  codeSystem: null,
  code: null,
  label: "An analyte",
  unit: "mg/dL",
  day,
  at,
  value,
  timing: "observation" as const,
  interval_min: 0,
});

test("places converted observation dots on the converted axis", () => {
  const fixture = fixtures.find(({ selection }) => selection.day === "2026-10-27")!;
  const gL = (id: string, at: string, value: number) => ({
    ...reading(id, "2026-10-27", at, value),
    unit: "g/L",
  });
  const [chart] = observationCharts([
    gL("first", "2026-10-27T07:00:00.000Z", 0.9),
    gL("second", "2026-10-27T15:00:00.000Z", 1.1),
  ]);
  const html = renderToStaticMarkup(
    <ReplayProvider selection={fixture.selection}>
      <YourDayChart chart={chart!} data={fixture.chartData} onRemove={() => {}} />
    </ReplayProvider>,
  );
  const tops = [...html.matchAll(/data-replay-observation[^>]*top:([\d.-]+)%/g)].map(
    ([, top]) => Number(top),
  );
  expect(html).toContain("90–110.0 mg/dL");
  expect(html).toContain("entered · Test lab");
  expect(tops).toHaveLength(2);
  expect(tops.every((top) => top >= 0 && top <= 100)).toBe(true);
});

test("LDL 1.32 after 1.28 g/L reads as on main: 132 after 128 mg/dL, a change of 4", () => {
  const fixture = fixtures.find(({ selection }) => selection.day === "2026-10-27")!;
  const ldl = (id: string, day: string, value: number) => ({
    ...reading(id, day, `${day}T07:40:00.000Z`, value),
    codeSystem: "http://loinc.org",
    code: "13457-7",
    label: "LDL cholesterol",
    unit: "g/L",
  });
  const [chart] = observationCharts([
    ldl("before", "2026-10-26", 1.28),
    ldl("now", "2026-10-27", 1.32),
  ]);
  expect(chart!.view).toMatchObject({ label: "mg/dL", scale: 100 });
  const html = renderToStaticMarkup(
    <ReplayProvider selection={fixture.selection}>
      <YourDayChart chart={chart!} data={fixture.chartData} onRemove={() => {}} />
    </ReplayProvider>,
  );
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  expect(text).toContain("132 mg/dL");
  expect(text).toContain("128 mg/dL");
  expect(text).not.toMatch(/1\.3 g\/L|same as the previous/i);
});

test("shows nightly values and reference bands without an intraday axis", () => {
  const html = renderChart("hrv_rmssd", "2026-10-27");
  expect(html).toContain('data-replay-chart="nightly-summary"');
  expect(html).toContain("Nightly summary");
  expect(html).toMatch(/space-y-2 pt-3"><p[^>]*>Nightly summary<\/p><p[^>]*text-4xl/);
  expect(html).toContain("Derived reference band:");
  expect(html).not.toMatch(/23:59|type="range"|<polyline|<rect|Daily range/);
});

test("plots step buckets as bars rather than a connected line", () => {
  const html = renderChart("steps", "2026-10-27");
  expect(html).toContain('data-replay-chart="intervals"');
  expect(html).toMatch(/<rect x="0" width="1\.04/);
  expect(html).not.toContain("<polyline");
});

test("shows a day's one reading as a pair, its value and time, not a chart", () => {
  const html = renderChart("blood_glucose", "2026-10-27");
  expect(html).toContain("data-single-reading");
  // Today's value large. Only this day is loaded, so no earlier result is
  // known: no "Previous" shown as missing.
  expect(html).toMatch(/At 07:25<\/p><p[^>]*><span class="text-5xl[^>]*>\d+<\/span>/);
  expect(html).not.toContain("Previous");
  expect(html).not.toMatch(
    /data-replay-observation|type="range"|<polyline|Daily range|Last recorded at/,
  );
});

test("a day's one result sits beside the previous one, in words on the kit's card", () => {
  const fixture = fixtures.find(({ selection }) => selection.day === "2026-10-27")!;
  const [chart] = observationCharts([
    reading("before", "2026-10-21", "2026-10-21T07:00:00.000Z", 90),
    reading("today", "2026-10-27", "2026-10-27T07:40:00.000Z", 96),
  ]);
  const html = renderToStaticMarkup(
    <ReplayProvider selection={fixture.selection}>
      <YourDayChart chart={chart!} data={fixture.chartData} kitStyle />
    </ReplayProvider>,
  );
  expect(html).toContain("At 08:40");
  expect(html).toContain("Previous · 21 Oct");
  expect(html).toContain(
    "An analyte was 96 mg/dL at 08:40, the day&#x27;s one reading, 6 mg/dL above the previous result (90 mg/dL on 21 Oct).",
  );
  expect(html).not.toContain('type="range"');
});

test("a chart card's title drops a trailing bracketed method, nothing else", () => {
  expect(cardTitle("Oxygen saturation (pulse oximetry)")).toBe("Oxygen saturation");
  expect(cardTitle("Heart rate variability (RMSSD)")).toBe("Heart rate variability");
  expect(cardTitle("LDL cholesterol")).toBe("LDL cholesterol");
  expect(cardTitle("(RMSSD)")).toBe("(RMSSD)");
});

describe("each chart draws in its category's colour, as the replay on the same page", () => {
  const kit = (id: YourDayChartId) => {
    const fixture = fixtures.find(({ selection }) => selection.day === "2026-10-27")!;
    const chart = charts.find((one) => one.id === id)!;
    return renderToStaticMarkup(
      <ReplayProvider selection={fixture.selection}>
        <YourDayChart chart={chart} data={fixture.chartData} kitStyle />
      </ReplayProvider>,
    );
  };

  test("heart rate: the dot and the line in heart red, never chart-3's plum", () => {
    const html = kit("heart_rate");
    expect(html).toMatch(
      /<polyline[^>]*class="text-area-heart fill-none stroke-current"/,
    );
    expect(html).toContain("text-area-heart");
    expect(html).not.toMatch(/chart-3/);
  });

  test("steps: the bars in activity amber", () => {
    const html = kit("steps");
    expect(html).toMatch(/<rect[^>]*class="text-area-activity stroke-card fill-current"/);
    expect(html).not.toMatch(/chart-3/);
  });

  test("glucose, sensor and blood: chart-2's ochre, never activity's amber", () => {
    for (const id of ["glucose", "blood_glucose"] as const) {
      const html = kit(id);
      expect(html).toContain("text-chart-2");
      expect(html).not.toContain("text-area-activity");
      expect(html).not.toContain("text-area-heart");
    }
  });

  test("a person's imported heart rate, steps and HRV take heart red and activity amber", () => {
    const fixture = fixtures.find(({ selection }) => selection.day === "2026-10-27")!;
    const imported = (code: string, unit: string, label: string) => {
      const [chart] = observationCharts([
        {
          ...reading(code, "2026-10-27", "2026-10-27T07:40:00.000Z", 60),
          provenance: "imported" as const,
          codeSystem: "http://loinc.org",
          code,
          unit,
          label,
        },
      ]);
      return renderToStaticMarkup(
        <ReplayProvider selection={fixture.selection}>
          <YourDayChart chart={chart!} data={fixture.chartData} kitStyle />
        </ReplayProvider>,
      );
    };
    expect(imported("8867-4", "/min", "Heart rate")).toContain("text-area-heart");
    expect(imported("80404-7", "ms", "Heart rate variability (SDNN)")).toContain(
      "text-area-heart",
    );
    expect(imported("55423-8", "{steps}", "Steps")).toContain("text-area-activity");
    expect(imported("8867-4", "/min", "Heart rate")).not.toContain("text-chart-1");
    // The same code in another unit, and a device's average with no code.
    expect(imported("8867-4", "bpm", "Heart rate")).toContain("text-area-heart");
    const [whoop] = observationCharts([
      {
        ...reading("whoop", "2026-10-27", "2026-10-27T07:40:00.000Z", 58),
        label: "WHOOP cycle average heart rate",
        unit: "/min",
      },
    ]);
    expect(
      renderToStaticMarkup(
        <ReplayProvider selection={fixture.selection}>
          <YourDayChart chart={whoop!} data={fixture.chartData} kitStyle />
        </ReplayProvider>,
      ),
    ).toContain("text-area-heart");
  });

  test("a single reading that is neither heart nor glucose is teal, not heart red", () => {
    const fixture = fixtures.find(({ selection }) => selection.day === "2026-10-27")!;
    const [chart] = observationCharts([
      { ...reading("today", "2026-10-27", "2026-10-27T07:40:00.000Z", 96), unit: "%" },
    ]);
    const html = renderToStaticMarkup(
      <ReplayProvider selection={fixture.selection}>
        <YourDayChart chart={chart!} data={fixture.chartData} kitStyle />
      </ReplayProvider>,
    );
    expect(html).toContain("text-chart-1");
    expect(html).not.toContain("text-area-heart");
  });
});
