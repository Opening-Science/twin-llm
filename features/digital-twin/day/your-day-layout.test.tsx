import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { YourDayLayout } from "./your-day-layout";
import { discoverYourDayCharts, type YourDayChartId } from "./charts/your-day-charts";
import { observationCharts } from "./charts/your-day-observations";
import { yourDayReplayFixtures } from "./data/your-day-replay-demo";
import { YourDayViewer } from "./your-day-viewer";
import { yourDayKit } from "./data/your-day-kit";
import { YOUR_DAY_COPY } from "../twin-page-copy";
import {
  DEMO_PERSON_A,
  DEMO_TEN_DAYS,
  DEMO_TIME_ZONE,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";

const demoDays = yourDayReplayFixtures();
const chartIds = discoverYourDayCharts(
  demoDays.map(({ chartData }) => chartData.day),
).map(({ id }) => id);
const { subject_ref, time_zone } = demoDays[0]!.selection;
const demoIdentity = { subject_ref, time_zone };

test("selects an Anchor lab observation as a replay chart without a predefined stream", () => {
  const charts = observationCharts(
    demoDays.flatMap(({ observations }) => observations ?? []),
  );
  const ferritin = charts.find(({ label }) => label === "Ferritin")!;
  const html = renderToStaticMarkup(
    <YourDayLayout
      initialDate="2026-10-27"
      demoDays={demoDays}
      demoIdentity={demoIdentity}
      initialChartIds={[ferritin.id]}
    >
      <p>Viewer</p>
    </YourDayLayout>,
  );
  expect(html).toContain(">Ferritin</h4>");
  expect(html).not.toContain("Show anatomy for Ferritin");
  // The day's one result: its value and time, not a chart.
  expect(html).toContain("At 08:40");
  expect(html).toContain("measured · Synthetic lab");
  expect(html).toContain("Synthetic data</p>");
  expect(html).toContain("data-single-reading");
  expect(html).not.toMatch(/data-replay-observation|<polyline/);
});

test("renders replay controls and events before playback begins", () => {
  const html = renderToStaticMarkup(
    <YourDayLayout
      initialDate="2026-10-27"
      demoDays={demoDays}
      demoIdentity={demoIdentity}
    >
      <p>Existing viewer is unavailable.</p>
    </YourDayLayout>,
  );
  expect(html).toContain('aria-label="Previous day"');
  expect(html).toContain('aria-label="Next day"');
  expect(html).toContain('aria-label="Play"');
  expect(html).not.toContain("Replay anatomy");
  expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>.*Replay date/);
  expect(html).not.toContain('type="date"');
  expect(html).toMatch(
    /<section[^>]*aria-labelledby="your-day-replay"[^>]*>.*<h2[^>]*>Replay Clock<\/h2>.*00:00.*aria-label="Seek replay time"/,
  );
  expect(html).toMatch(/font-mono[^"]*text-area-sleep">00:00/);
  expect(html).toMatch(
    /class="sr-only">Sleep: Sleep; Heart rate: Sleep; Glucose: Overnight fasting</,
  );
  expect(html).not.toContain("overlapping events");
  expect(html.match(/Replay Clock/g)).toHaveLength(1);
  expect(html).not.toContain(">Your Day</h2>");
  expect(html).toContain("twin-replay-charts");
  expect(html).not.toContain('href="/digital-twin"');
  expect(html.indexOf("Existing viewer")).toBeLessThan(html.indexOf("Replay Clock"));
  expect(html.indexOf("Existing viewer")).toBeLessThan(html.indexOf("Biomarker charts"));
  expect(html.indexOf("Biomarker charts")).toBeLessThan(html.indexOf("Replay Clock"));
  expect(html).not.toContain("Daily replay");
  expect(html).toContain(YOUR_DAY_COPY.particlesNote);
  expect(html).toContain(">Heart rate</h4>");
  expect(html).toContain(">Sensor glucose</h4>");
  expect(html).toMatch(
    /<button[^>]*aria-label="Show anatomy for Heart rate" aria-pressed="false"[^>]*><svg[^>]*lucide-focus/,
  );
  // Every chart with an organ shows its Focus button, not only the kit's cards.
  expect(html).toMatch(
    /<button[^>]*aria-label="Show anatomy for Sensor glucose"[^>]*><svg[^>]*lucide-focus/,
  );
  expect(html).not.toContain('aria-label="Show anatomy for Steps"');
  expect(html).toContain("mg/dL");
  expect(chartIds).toHaveLength(6);
  expect(html.match(/<p>Synthetic data<\/p>/g)).toHaveLength(6);
  expect(html.match(/Daily range/g)).toHaveLength(3);
  // The seek bar and three charts; blood glucose has one reading, so shows its value.
  expect(html.match(/type="range"/g)).toHaveLength(4);
  expect(html.match(/data-single-reading/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Play"');
  expect(html.match(/data-replay-track/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Replay speed"');
  // No event points under the seek bar: the event playing and the legend sit there.
  expect(html).toContain('aria-label="Seek to Sleep:');
  expect(html.match(/aria-label="Seek to /g)).toHaveLength(1);
  expect(html.indexOf('aria-label="Seek replay time"')).toBeLessThan(
    html.indexOf('aria-label="Seek to Sleep:'),
  );
  expect(html).toContain('aria-label="Event types"');
  // The legend shows on every width: the stripes never stand without their words.
  expect(html).not.toMatch(/aria-label="Event types" class="[^"]*\bhidden\b/);
  for (const [icon, label] of [
    ["dumbbell", "Workout"],
    ["person-standing", "Activity"],
    ["moon", "Sleep"],
    ["heart-pulse", "Heart rate"],
    ["droplet", "Glucose"],
  ]) {
    expect(html).toMatch(
      new RegExp(
        `<li[^>]*class="[^"]*items-center[^"]*"[^>]*>(<span aria-hidden="true"[^>]*></span>)?<svg[^>]*class="[^"]*lucide-${icon}[^"]*"[^>]*>.*?</svg><span>${label}</span></li>`,
      ),
    );
  }
  // A workout and other activity share the activity colour and differ by
  // fill: solid and striped, each with its swatch in the legend.
  expect(html).toMatch(
    /<span aria-hidden="true" class="[^"]*text-area-activity bg-current"[^>]*><\/span><svg[^>]*lucide-dumbbell/,
  );
  expect(html).toMatch(
    /<span aria-hidden="true" class="[^"]*text-area-activity"[^>]*style="background-image:repeating-linear-gradient[^"]*"[^>]*><\/span><svg[^>]*lucide-person-standing/,
  );
  expect(html).not.toContain("text-chart-2 bg-current");
  // On the track itself: the workout solid, the other activity striped, both amber.
  expect(html).toMatch(
    /class="[^"]*text-area-activity bg-current"[^>]*data-fill="solid"/,
  );
  expect(html).toMatch(
    /class="[^"]*text-area-activity"[^>]*style="background-image:repeating-linear-gradient[^"]*"[^>]*data-fill="striped"/,
  );
  // The heart keeps its red in the legend, glucose its ochre.
  expect(html).toMatch(/<svg[^>]*class="[^"]*lucide-heart-pulse[^"]*text-area-heart/);
  expect(html).toMatch(/<svg[^>]*class="[^"]*lucide-droplet[^"]*text-chart-2/);
  expect(html).toContain(">Synthetic data</span>");
  expect(html).not.toContain('aria-label="Replay vitals"');
  expect(html).not.toContain("Demo readings");
  expect(html).not.toContain("illustrative paths baked along");
  expect(html).toContain('docs/glucose-particles.md#attribution"');
  expect(html).not.toMatch(/Event details|Synthetic demonstration/);
  expect(html).toContain('aria-label="Remove Heart rate chart"');
  expect(html).toMatch(
    /twin-day-tools[^>]*>.*Replay date.*aria-haspopup="dialog"[^>]*>.*?Add biomarkers<\/button>/,
  );
  expect(html).not.toContain(">Anatomy</h3>");
  expect(html).not.toContain("not your scan");
});

test("shows an empty state without old events or charts on a non-demo date", () => {
  const html = renderToStaticMarkup(
    <YourDayLayout
      initialDate="2026-11-25"
      demoDays={demoDays}
      demoIdentity={demoIdentity}
    >
      <p>Viewer is still available.</p>
    </YourDayLayout>,
  );
  expect(html).toContain("Viewer is still available.");
  expect(html).toContain("No synthetic replay data for this date.");
  expect(html).toMatch(/font-mono[^"]*text-foreground">--:--/);
  expect(html).toMatch(
    /<section[^>]*aria-labelledby="your-day-replay"[^>]*>.*<circle cx="8" cy="8" r="6">/,
  );
  expect(html).toContain("No readings for this day.");
  expect(html).not.toMatch(/Seek replay time|Seek to |<p>Synthetic data<\/p>/);
});

test("supports zero or six distinct cards independently of the replay controls", () => {
  const render = (initialChartIds: readonly YourDayChartId[]) =>
    renderToStaticMarkup(
      <YourDayLayout
        initialDate="2026-10-27"
        demoDays={demoDays}
        demoIdentity={demoIdentity}
        initialChartIds={initialChartIds}
      >
        <p>Viewer</p>
      </YourDayLayout>,
    );
  const empty = render([]);
  expect(empty).toContain("Add charts to see biomarker readings here.");
  expect(empty).toContain('aria-label="Seek replay time"');
  expect(empty).toContain("0 charts selected");
  expect(empty).not.toContain('aria-label="Remove Activity chart"');
  expect(empty).toContain('aria-label="Biomarker results pages"');
  expect(empty).toContain('aria-current="page"');
  expect(empty).toContain('aria-label="Go to first page"');
  expect(empty).toContain('aria-label="Go to last page"');
  const two = render(["heart_rate", "glucose"]);
  expect(two).toContain("2 charts selected");
  expect(two.match(/<input[^>]*type="checkbox"[^>]*checked=""/g)).toHaveLength(2);
  // Every chart asked for shows, once each; there is no limit.
  expect(render([...chartIds, ...chartIds]).match(/aria-label="Remove /g)).toHaveLength(
    chartIds.length,
  );
  const activity = render(["activity"]);
  expect(activity).toMatch(/<article[^>]*aria-label="Activity"[^>]*data-state="default"/);
  // Compacted like the other cards by the grid's styles in globals.css.
  expect(activity).toMatch(
    /class="[^"]*\byour-day-fixed-grid\b[^"]*"><div[^>]*><article[^>]*aria-label="Activity"/,
  );
  expect(activity).toMatch(
    /<article[^>]*aria-label="Activity"[\s\S]*?<p data-chart-explanation=""/,
  );
  expect(activity).toMatch(/<ul class="[^"]*\bflex-\[3\][^"]*\boverflow-y-auto\b/);
  expect(activity).toContain('aria-label="Remove Activity chart"');
  expect(activity).toContain('aria-label="Seek to Vigorous activity at 18:00 (Oura)"');
});

test("explains lab particles directly after the anatomy and particle credits", () => {
  const charts = observationCharts(
    demoDays.flatMap(({ observations }) => observations ?? []),
  );
  const labs = charts.filter(
    ({ particleSource }) =>
      particleSource?.kind === "ldl" || particleSource?.kind === "crp",
  );
  const html = renderToStaticMarkup(
    <YourDayLayout
      initialDate="2026-10-27"
      demoDays={demoDays}
      demoIdentity={demoIdentity}
      initialChartIds={labs.map(({ id }) => id)}
    />,
  );
  expect(html).toContain(">LDL cholesterol</h4>");
  expect(html).toContain(">C-reactive protein</h4>");
  expect(html).not.toContain('aria-label="Replay particle sources"');
  expect(html).toContain(`>Particle credits</a>. ${YOUR_DAY_COPY.particlesNote}</p>`);
});

test("the atlas viewport has an accessible name and no on-screen controls", () => {
  const html = renderToStaticMarkup(<YourDayViewer />);
  expect(html).toContain('role="img" aria-label="Organ-level 3D reference anatomy"');
  expect(html).not.toMatch(/<(button|select|input|summary|h[1-6])\b/);
  expect(html).not.toContain("tabindex=");
});

test("the selected organ and clear action are in the viewport before any hover", () => {
  const html = renderToStaticMarkup(
    <YourDayViewer organ={{ id: "heart", label: "Heart" }} onClearOrgan={() => {}} />,
  );
  expect(html).toMatch(
    /bottom-3[^"]*"><div[^>]*><span>Heart<\/span><button[^>]*>Clear selection<\/button>/,
  );
});

test("personal replay shows the atlas and does not display a future chart reading", () => {
  const [fixture] = demoDays;
  const day = fixture!.selection.day;
  const selection = { ...fixture!.selection, subject_ref: "personal" };
  const html = renderToStaticMarkup(
    <YourDayLayout
      initialDate={day}
      demoIdentity={selection}
      personal
      demoDays={[
        {
          selection,
          notice: null,
          events: [],
          phases: [],
          chartData: {
            day: {
              ...selection,
              origin: "recorded",
              notice: null,
              readings: [],
              events: [],
              narrations: [],
            },
          },
          observations: [
            {
              id: "apple-heart",
              codeSystem: "http://loinc.org",
              code: "8867-4",
              unit: "/min",
              value: 83,
              day,
              at: `${day}T08:00:00Z`,
              source: "Imported record",
              sourceId: "import:apple",
              provenance: "imported",
              label: "Heart rate",
              timing: "observation",
              interval_min: 0,
            },
          ],
        },
      ]}
    />,
  );
  expect(html).toContain('role="img" aria-label="Organ-level 3D reference anatomy"');
  expect(html).toContain("Personal readings");
  expect(html).toContain('class="twin-replay-chart-grid ');
  expect(html.match(/No reading yet at this time\./g)).toHaveLength(2);
  expect(html).not.toContain(">83");
});

test("the compact kit grid puts sleep first and gives nightly metrics separate cells", () => {
  const scope = { subject_ref: DEMO_PERSON_A, time_zone: DEMO_TIME_ZONE };
  const html = renderToStaticMarkup(
    <YourDayLayout
      initialDate="2026-10-27"
      demoDays={demoDays}
      demoIdentity={scope}
      kit={yourDayKit(demoReplayDays(DEMO_PERSON_A), scope, DEMO_TEN_DAYS)}
    >
      <p>Viewer</p>
    </YourDayLayout>,
  );
  expect(html).not.toContain("your-day-lead");
  const grid = html.slice(html.indexOf('class="twin-replay-chart-grid'));
  const labels = [...grid.matchAll(/<article aria-label="([^"]+)"/g)].map(
    ([, label]) => label,
  );
  expect(labels.slice(0, 2)).toEqual(["Sleep: Stages", "Sleep: Score"]);
  expect(labels.slice(2, 4)).toEqual(["Resting heart rate", "HRV"]);
  const cells = [...grid.matchAll(/style="--two:(\d);--three:(\d);/g)].map(
    ([, two, three]) => [two, three],
  );
  expect(cells.slice(0, 4)).toEqual([
    ["1", "2"], // Stages shares the row with Score at either width.
    ["1", "1"],
    ["1", "1"], // Resting heart rate and HRV no longer share a grid cell.
    ["1", "1"],
  ]);
  expect(html).toContain("Remove Sleep chart");
  expect(html).toContain(`aria-label="${YOUR_DAY_COPY.picker.group}"`);
  expect(grid).toMatch(/class="twin-replay-chart-grid [^"]*\byour-day-grid\b/);
  expect(html).toMatch(/class="twin-replay-charts [^"]*\byour-day-cards\b/);
  expect(html).toContain("twin-workspace-content");
  expect(html).not.toContain("your-day-phone-charts");
  // The replay opens at 00:00, inside last night: the stages follow it.
  expect(grid).toMatch(/<p data-chart-explanation=""[^>]*>[^<]+ in deep sleep so far\./);
  expect(grid).toContain("data-hypnogram-now");
  expect(grid).toMatch(
    /aria-label="Data source: Synthetic"[^>]*><svg[^]*?<\/svg><\/button><button[^>]*aria-label="Remove Sleep chart"/,
  );
  expect(grid).toMatch(/data-sleep-plot=""[^]*?viewBox="0 0 320 136"/);
  expect(grid).toContain('aria-label="Data source: Measured"');
  const resting = grid.match(
    /<article aria-label="Resting heart rate"[\s\S]*?<\/article>/,
  )?.[0];
  expect(resting).toContain('class="flex flex-1 flex-col justify-center py-2"');
  expect(resting).toContain('class="flex items-end justify-center gap-3"');
  expect(resting).toMatch(/Last night<\/p>[\s\S]*?text-5xl[^"]*">62<\/span>/);
  expect(resting).toMatch(/Usual<\/p><p[^>]*text-lg[^>]*><span>54<\/span>/);
  expect(grid).toContain('aria-label="Data source: Derived"');
  expect(grid).not.toContain('class="provenance-tag"');
  expect(grid).toContain("00:00");
  expect(grid).toContain("No readings yet at this replay time.");
  expect(grid).toMatch(
    /<header[^>]*>[^]*?aria-label="Remove Sleep chart"[^]*?<\/header>/,
  );
  expect(html.indexOf("Replay Clock")).toBeGreaterThan(html.indexOf("your-day-grid"));
});

test("the chart picker offers saved panels and a way to save the selection (#944)", () => {
  const html = renderToStaticMarkup(
    <YourDayLayout
      initialDate="2026-10-27"
      demoDays={demoDays}
      demoIdentity={demoIdentity}
    >
      <p>Viewer</p>
    </YourDayLayout>,
  );
  const panels = YOUR_DAY_COPY.chartPicker.panels;
  expect(html).toContain(`>${panels.title}</h3>`);
  expect(html).toContain(panels.none);
  expect(html).toContain(`>${panels.nameLabel}</label>`);
  expect(html).toContain(panels.save);
});

test("the organ-effects caption heads the chart column, before the cards, not over the 3D view", () => {
  const html = renderToStaticMarkup(
    <YourDayLayout
      initialDate="2026-10-27"
      demoDays={demoDays}
      demoIdentity={demoIdentity}
    >
      <p>Viewer</p>
    </YourDayLayout>,
  );
  const caption = html.indexOf("data-organ-effects-caption");
  expect(caption).toBeGreaterThan(-1);
  expect(html.match(/data-organ-effects-caption/g)).toHaveLength(1);
  expect(caption).toBeLessThan(html.indexOf('id="your-day-charts"'));
  // Not in the viewer's own section.
  const viewer =
    html.match(/<section aria-label="Anatomy viewer".*?<\/section>/)?.[0] ?? "";
  expect(viewer).not.toContain("data-organ-effects-caption");
});
