import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { SITE_PAGES } from "@/infrastructure/site-pages";

import { HealthScreen } from "./health-screen";
import { HEALTH_ROWS, healthRows, SCANS_HREF, TODAY_ROWS } from "./main-pages-copy";
import { TodayScreen } from "./today-screen";

const hrefs = (html: string): string[] =>
  [...html.matchAll(/<a[^>]*href="([^"]+)"/g)].map((match) => match[1]!);

describe("Today", () => {
  const html = renderToStaticMarkup(
    createElement(TodayScreen, {
      readings: createElement("p", null, "own readings"),
      exampleDay: createElement("p", null, "synthetic day"),
    }),
  );

  test("own readings come first, and the example day has a heading of its own", () => {
    const order = ["Your readings", "own readings", "Example day", "synthetic day"];
    const places = order.map((text) => html.indexOf(text));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  test("opens Your Day and Twin Recap", () => {
    expect(hrefs(html)).toEqual(["/digital-twin/your-day", "/digital-twin/recap"]);
  });
});

describe("Health", () => {
  test("one link for each place", () => {
    const html = renderToStaticMarkup(createElement(HealthScreen, { scansOff: false }));
    expect(hrefs(html)).toEqual(HEALTH_ROWS.map(({ href }) => href));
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
