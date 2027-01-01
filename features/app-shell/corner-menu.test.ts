import { describe, expect, test } from "bun:test";

import { mainPageOf, SITE_PAGES } from "@/infrastructure/site-pages";

import {
  CORNER_LINKS,
  isCurrentLink,
  RESEARCH_LINKS,
  researchLinksFor,
} from "./corner-menu";

describe("the corner menu", () => {
  test("the Mac app shows no Lab, no generator and no kiosk", () => {
    expect(researchLinksFor(true).map(({ key }) => key)).toEqual(["models", "cohort"]);
    expect(researchLinksFor(false)).toEqual(RESEARCH_LINKS);
  });

  test("nothing in the Mac app asks for a new tab, which would replace its window", () => {
    expect(researchLinksFor(true).filter(({ newTab }) => newTab)).toEqual([]);
  });

  test("its links are on none of the four pages, so the bar marks nothing there", () => {
    for (const { href } of [...CORNER_LINKS, ...RESEARCH_LINKS])
      expect([href, mainPageOf(href)]).toEqual([href, null]);
  });

  test("leads to every listed page that no main page holds", () => {
    const links = [...CORNER_LINKS, ...RESEARCH_LINKS].map(({ href }) => href);
    const missing = SITE_PAGES.filter(
      ({ href, on }) => on === null && !links.some((link) => isCurrentLink(link, href)),
    );
    expect(missing).toEqual([]);
  });

  test("a link is current on its address and below, never on a longer name", () => {
    expect(isCurrentLink("/models", "/models")).toBe(true);
    expect(isCurrentLink("/models", "/models/x")).toBe(true);
    expect(isCurrentLink("/models", "/modelsx")).toBe(false);
    expect(isCurrentLink("/lab", null)).toBe(false);
  });
});
