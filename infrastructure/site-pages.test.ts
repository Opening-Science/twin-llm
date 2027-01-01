import { describe, expect, test } from "bun:test";

import { MAIN_PAGES, type MainPage, mainPageOf, SITE_PAGES } from "./site-pages";

describe("mainPageOf", () => {
  const cases: readonly (readonly [string, MainPage | null])[] = [
    ["/", "ask"],
    ["/t/abc", "ask"],
    ["/customize", "ask"],
    ["/customize/skills/new", "ask"],
    ["/customize/agents/a1", "ask"],
    ["/customize/tasks", "ask"],
    ["/today", "today"],
    ["/health", "health"],
    ["/dashboard", "today"],
    ["/digital-twin/your-day", "today"],
    ["/digital-twin/recap", "today"],
    ["/digital-twin", "body"],
    ["/digital-twin/organ/brain", "body"],
    ["/scans", "body"],
    ["/health-map", "health"],
    ["/customize/connectors", "health"],
    ["/customize/data", "health"],
    ["/customize/data/cohort/subjects", null],
    ["/customize/memory", null],
    ["/customize/privacy", null],
    ["/customize/settings", null],
    ["/models", null],
    ["/lab/checks", null],
    ["/docs", null],
    ["/start", null],
  ];

  test.each(cases)("%s", (path, page) => {
    expect(mainPageOf(path)).toBe(page);
  });

  test("never matches a longer name that only begins the same", () => {
    expect(mainPageOf("/scanset")).toBeNull();
    expect(mainPageOf("/digital-twins")).toBeNull();
    expect(mainPageOf("/dashboards")).toBeNull();
  });

  test("no page before the address is known", () => {
    expect(mainPageOf(null)).toBeNull();
  });

  test("every page is reached by some address", () => {
    expect(new Set(cases.flatMap(([, page]) => page ?? []))).toEqual(new Set(MAIN_PAGES));
  });

  test("every listed page is on the main page it names", () => {
    for (const { href, on } of SITE_PAGES)
      expect([href, mainPageOf(href)]).toEqual([href, on]);
  });

  test("no address is listed twice", () => {
    expect(new Set(SITE_PAGES.map(({ href }) => href)).size).toBe(SITE_PAGES.length);
  });
});
