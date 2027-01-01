import { describe, expect, test } from "bun:test";

import { SITE_PAGES } from "@/infrastructure/site-pages";

import { isCurrentSection, SECTIONS, sectionsFor } from "./sections";

describe("sections", () => {
  test("the Mac app's server shows all but the Lab", () => {
    expect(sectionsFor(true, false).map(({ key }) => key)).toEqual(
      SECTIONS.map(({ key }) => key).filter((key) => key !== "lab"),
    );
    expect(sectionsFor(false, false)).toEqual(SECTIONS);
  });

  test("Scans, and nothing else, goes while CT scans are off", () => {
    expect(sectionsFor(false, true)).toEqual(
      SECTIONS.filter(({ key }) => key !== "scans"),
    );
  });

  test("are listed in the sidebar's order", () => {
    expect(SECTIONS.map(({ key, href }) => [key, href])).toEqual([
      ["home", "/"],
      ["dashboard", "/dashboard"],
      ["scans", "/scans"],
      ["twin", "/digital-twin"],
      ["customize", "/customize"],
      ["models", "/models"],
      ["lab", "/lab"],
      ["docs", "/docs"],
      ["start", "/start"],
    ]);
  });

  test("are all in the one list of pages that search uses", () => {
    const listed = SITE_PAGES.map(({ href }) => href);
    expect(SECTIONS.filter(({ href }) => !listed.includes(href))).toEqual([]);
  });

  test("home is current on / and on saved threads", () => {
    expect(isCurrentSection("/", "/")).toBe(true);
    expect(isCurrentSection("/", "/t/abc")).toBe(true);
    expect(isCurrentSection("/", "/models")).toBe(false);
  });

  test("a section is current on its path and below, never on a longer name", () => {
    expect(isCurrentSection("/models", "/models")).toBe(true);
    expect(isCurrentSection("/models", "/models/x")).toBe(true);
    expect(isCurrentSection("/models", "/modelsx")).toBe(false);
    expect(isCurrentSection("/customize", "/customize/tasks")).toBe(true);
    expect(isCurrentSection("/lab", null)).toBe(false);
    expect(isCurrentSection("/dashboard", "/dashboard")).toBe(true);
    expect(isCurrentSection("/", "/dashboard")).toBe(false);
  });
});
