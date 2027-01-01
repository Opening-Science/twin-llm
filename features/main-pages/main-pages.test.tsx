import { describe, expect, test } from "bun:test";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { SITE_PAGES } from "@/infrastructure/site-pages";

import type { AreaReading } from "./area";
import { AreaTiles } from "./area-tiles";
import { HealthScreen } from "./health-screen";
import { HEALTH_ROWS, healthRows, SCANS_HREF, TODAY_ROWS } from "./main-pages-copy";
import { TodayScreen } from "./today-screen";

const hrefs = (html: string): string[] =>
  [...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map((match) => match[1]!);

describe("Today", () => {
  const page = (over: Partial<ComponentProps<typeof TodayScreen>> = {}) =>
    renderToStaticMarkup(
      createElement(TodayScreen, {
        twin: createElement("p", null, "the twin"),
        newest: [],
        synthetic: false,
        today: "2027-01-01",
        notLinked: null,
        readings: createElement("p", null, "own readings"),
        exampleDay: createElement("p", null, "synthetic day"),
        ...over,
      }),
    );
  const html = page();
  const sleep: AreaReading = {
    area: "sleep",
    text: "7 hr 24 min",
    short: "7:24",
    measure: "Sleep: Duration",
    date: "2027-01-01",
    source: "Oura",
    night: true,
  };

  test("own readings come first, and the example day has a heading of its own", () => {
    const order = [">Readings<", "own readings", "Example day", "synthetic day"];
    const places = order.map((text) => html.indexOf(text));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  test("opens Your Day, Twin Recap and the Dashboard", () => {
    expect(hrefs(html)).toEqual([
      "/digital-twin",
      "/digital-twin/your-day",
      "/digital-twin/recap",
      "/dashboard",
    ]);
  });

  test("a night dated today is last night; an older one never is", () => {
    expect(page({ newest: [sleep] })).toContain("Last night");
    const older = page({ newest: [{ ...sleep, date: "2026-12-30" }] });
    expect(older).toContain("Latest night");
    expect(older).not.toContain("Last night");
    expect(older).toContain("Woke on 30 Dec 2026 · Oura");
  });

  test("synthetic readings are labelled and keep the way to link a wearable", () => {
    const shown = page({
      newest: [{ ...sleep, date: "2026-10-29", source: "Synthetic person" }],
      synthetic: true,
      readings: null,
      notLinked: { text: "None linked.", link: { label: "Link one", href: "/x" } },
    });
    expect(shown).toContain("Synthetic data");
    expect(shown).toContain("Latest night");
    expect(hrefs(shown)[0]).toBe("/x");
    expect(page({ newest: [sleep] })).not.toContain("Synthetic data");
  });

  test("a sleep that may be a nap is never called a night", () => {
    const shown = page({ newest: [{ ...sleep, night: false }] });
    expect(shown).toContain("Latest sleep");
    expect(shown).not.toContain("night<");
  });

  test("a circle shows its day when the reading is not from today", () => {
    const heart: AreaReading = {
      area: "heart",
      text: "52 bpm",
      short: "52",
      measure: "Heart: During sleep",
      date: "2026-11-02",
      source: "Oura",
    };
    expect(page({ newest: [sleep, heart] })).toContain(
      'during sleep<span class="block">2 Nov 2026</span>',
    );
    expect(page({ newest: [{ ...heart, date: "2027-01-01" }] })).not.toContain(
      'class="block">1 Jan 2027',
    );
  });

  test("time in bed is never called time asleep", () => {
    expect(page({ newest: [sleep] })).toContain("hours asleep");
    const bed = page({ newest: [{ ...sleep, inBed: true }] });
    expect(bed).toContain("hours in bed");
    expect(bed).not.toContain("asleep");
  });

  test("a circle carries its name and, for a screen reader, what, when and from where", () => {
    const shown = page({ newest: [sleep] });
    expect(shown).toContain(">Sleep</span>");
    expect(shown).toContain("Sleep: 7 hr 24 min. Duration, 1 Jan 2027, Oura.");
  });

  test("with nothing linked: how to link one, no numbers and no charts", () => {
    const empty = page({
      readings: null,
      notLinked: { text: "None linked.", link: { label: "Link one", href: "/x" } },
    });
    expect(empty).toContain("None linked.");
    expect(hrefs(empty)[0]).toBe("/x");
    expect(empty).not.toContain("today-hero-reading");
    expect(empty).not.toContain("night");
    expect(empty).not.toContain(">Readings<");
  });
});

describe("Health", () => {
  const page = (readings: readonly AreaReading[], synthetic = false) =>
    renderToStaticMarkup(
      createElement(HealthScreen, { readings, synthetic, scansOff: false }),
    );

  test("synthetic readings are labelled, and only those", () => {
    expect(page([], true)).toContain("Synthetic data");
    expect(page([])).not.toContain("Synthetic data");
  });

  test("four tiles, then one link for each place", () => {
    const links = hrefs(page([]));
    expect(links.slice(4)).toEqual(HEALTH_ROWS.map(({ href }) => href));
  });

  test("a tile shows its value, day and source; one without says so", () => {
    const html = page([
      {
        area: "heart",
        text: "58 bpm",
        short: "58",
        measure: "Heart: Resting",
        date: "2026-12-31",
        source: "WHOOP",
      },
    ]);
    expect(html).toContain("58 bpm");
    expect(html).toContain("Resting heart rate</span>31 Dec 2026 · WHOOP");
    expect(html.match(/No readings yet/g)).toHaveLength(3);
    const connect = "/customize/connectors";
    expect(hrefs(html).slice(0, 4)).toEqual([connect, "/today", connect, connect]);
  });

  test("Scans, and nothing else, goes while CT scans are off", () => {
    expect(healthRows(true)).toEqual(
      HEALTH_ROWS.filter(({ href }) => href !== SCANS_HREF),
    );
    expect(healthRows(true).length).toBe(HEALTH_ROWS.length - 1);
  });
});

test("every row opens a page that search knows too", () => {
  const listed = SITE_PAGES.map(({ href }) => href);
  const rows = [...TODAY_ROWS, ...HEALTH_ROWS];
  expect(rows.filter(({ href }) => !listed.includes(href))).toEqual([]);
});

test("a tile draws the kit's line only when there are days to join", () => {
  const tile = (days: readonly (number | null)[]) =>
    renderToStaticMarkup(
      <AreaTiles
        readings={[
          {
            area: "heart",
            text: "52 bpm",
            short: "52",
            measure: "Heart: Resting",
            date: "2027-01-01",
            source: "WHOOP",
            days,
          },
        ]}
      />,
    );
  expect(tile([54, null, 53, 52])).toContain('data-state="default"');
  expect(tile([54, null, null, 52])).not.toContain("data-state");
});
