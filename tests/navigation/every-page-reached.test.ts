import { expect, test } from "bun:test";

import { CORNER_LINKS, RESEARCH_LINKS } from "@/features/app-shell/corner-menu";
import { PAGE_LINK } from "@/features/app-shell/page-bar";
import { ASK_LINKS } from "@/features/app-shell/threads-panel";
import { HEALTH_ROWS, TODAY_ROWS } from "@/features/main-pages/main-pages-copy";
import { SITE_PAGES } from "@/infrastructure/site-pages";

/** Linked from a page of their own: the skills, and the cohort's own tabs. */
const DEEPER = [
  "/customize/skills/new",
  "/customize/data/cohort/subjects",
  "/customize/data/cohort/training",
];

test("every page that search lists has a link in the bar, the menu or a main page", () => {
  const linked = new Set<string>([
    ...Object.values(PAGE_LINK).map(({ href }) => href),
    ...[...CORNER_LINKS, ...RESEARCH_LINKS, ...ASK_LINKS].map(({ href }) => href),
    ...[...TODAY_ROWS, ...HEALTH_ROWS].map(({ href }) => href),
    ...DEEPER,
  ]);
  expect(SITE_PAGES.filter(({ href }) => !linked.has(href))).toEqual([]);
});
