import { describe, expect, test } from "bun:test";

import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { pageItems } from "./search-items";

/**
 * Every page in the app frame can be found by search, unless it is named
 * below with the reason it is left out. A new page that is neither fails
 * here, so search can't quietly fall behind the menu again.
 */
const LEFT_OUT: Readonly<Record<string, string>> = {
  "/connectors": "old address, forwards to Customize · Connectors",
  "/wearables": "old address, forwards to Connectors",
  "/data": "old address, forwards to the cohort pages",
  "/customize/skills": "old address, forwards to Customize",
  "/digital-twin/your-10-days": "old address, opens Your Day",
  "/lab/design": "the chart gallery, a page for building charts, not for people",
};

const SHELL = join(import.meta.dir, "..", "..", "app", "(shell)");

const pagePaths = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pagePaths(path);
    return entry.name === "page.tsx" ? [path] : [];
  });

/** `app/(shell)/(home)/page.tsx` → `/`; route groups dropped; null for a page with a variable part. */
const routeOf = (file: string): string | null => {
  const parts = relative(SHELL, file)
    .split(sep)
    .slice(0, -1)
    .filter((part) => !/^\(.+\)$/.test(part));
  const fixed: string[] = [];
  for (const part of parts) {
    if (part.startsWith("[[")) break;
    if (part.startsWith("[")) return null;
    fixed.push(part);
  }
  return `/${fixed.join("/")}`;
};

describe("search knows every page", () => {
  test("each fixed page is offered, or left out for a reason", () => {
    const labParts = [
      "checks",
      "simulations",
      "evaluations",
      "benchmark",
      "results",
      "jobs",
      "rate",
    ].map((part) => ({ title: part, line: part, path: `/lab/${part}` }));
    const offered = new Set(
      pageItems(labParts).flatMap((item) => (item.href === undefined ? [] : [item.href])),
    );
    const routes = pagePaths(SHELL)
      .map(routeOf)
      .filter((route): route is string => route !== null);
    const missing = routes.filter((route) => !offered.has(route) && !(route in LEFT_OUT));
    expect(missing).toEqual([]);
  });
});
