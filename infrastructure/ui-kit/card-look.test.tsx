import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import {
  CARD_HEADLINE,
  CARD_INNER,
  CARD_PAIR_NUMBER,
  CARD_TWO_COLUMNS,
} from "@/infrastructure/charts/kit/card-steps";
import { InsightCard } from "@/infrastructure/charts/kit/c03-insight-card";
import { LabResultCard } from "@/infrastructure/charts/kit/r2-lab-result-card";

/**
 * Cards keep the design system's look (docs/design-system.md, "Cards and
 * panels" and "Corners, shadow and layers"): one 20 px corner, and kit cards
 * that follow their own width.
 */

const root = join(import.meta.dir, "..", "..");
const css = readFileSync(join(root, "app/globals.css"), "utf8");

const rule = (selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  expect(start).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start));
};

describe("every card has the card corner", () => {
  test(".surface uses the 20 px card radius", () => {
    expect(rule("  .surface")).toContain("border-radius: var(--radius-card);");
  });

  test("the scan page's picture matches the card beside it", () => {
    expect(rule(".scan-stage")).toContain("border-radius: var(--radius-card);");
  });

  test.each([".task-toast", ".activity-panel", ".your-day-replay-bar"])(
    "%s is not a card and keeps the 14 px corner",
    (selector) => {
      expect(rule(selector)).toContain("rounded-xl");
    },
  );

  test("the prompt box is one row with round ends", () => {
    expect(rule(".prompt-form")).toContain("rounded-[1.625rem]");
    expect(rule(".prompt-form")).toContain("lg:rounded-[1.875rem]");
  });
});

describe("kit cards follow their own width", () => {
  test("the steps are the design system's", () => {
    expect(CARD_INNER).toContain("min-h-0 flex-1");
    expect(CARD_INNER).toContain(
      "p-card-wide @max-lg/card:p-card @max-xs/card:p-card-narrow",
    );
    expect(CARD_HEADLINE).toBe(
      "text-hero @max-lg/card:text-4xl @max-xs/card:text-figure",
    );
    expect(CARD_PAIR_NUMBER).toContain("@max-xs/card:text-figure");
    expect(CARD_TWO_COLUMNS).toContain("grid-cols-2 @max-xs/card:grid-cols-1");
  });

  test.each([
    [
      "InsightCard",
      renderToStaticMarkup(<InsightCard category="sleep" label="Sleep" sentence="x" />),
    ],
    [
      "LabResultCard",
      renderToStaticMarkup(
        <LabResultCard
          category="vitals"
          title="Result"
          sentence="x"
          outcome={{ word: "Pass", tone: "pass" }}
          rows={[{ label: "Score", value: "1" }]}
        />,
      ),
    ],
  ])("%s is the card container, padded inside its frame", (_name, html) => {
    expect(html).toContain('class="surface @container/card flex flex-col"');
    expect(html).toContain(`class="${CARD_INNER}"`);
    expect(html).not.toContain("rounded-card");
    expect(html).not.toContain(" p-5");
  });
});
