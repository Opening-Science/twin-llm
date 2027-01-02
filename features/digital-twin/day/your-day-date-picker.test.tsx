import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import { YourDayDatePicker } from "./your-day-date-picker";

describe("the date button", () => {
  test("names the whole date, and only its year goes on a phone", () => {
    const html = renderToStaticMarkup(
      <YourDayDatePicker
        selection={{ mode: "day", day: "2026-10-27" }}
        onSelect={() => {}}
      />,
    );
    expect(html).toContain('Tue 27 Oct<span class="max-sm:sr-only"> 2026</span>');
  });

  test("on the narrowest phones the button beside it gives up room for the date", () => {
    const css = readFileSync(join(import.meta.dir, "../../../app/globals.css"), "utf8");
    const narrow = css.slice(css.indexOf("@container twin-header (width < 20rem)"));
    expect(narrow).toMatch(
      /^[^{]*\{\s*\.twin-day-tools > button \{\s*padding-inline: 0\.5rem;\s*\}\s*\.twin-day-tools > button > svg \{\s*display: none;/,
    );
  });

  test("a range keeps its own words", () => {
    const html = renderToStaticMarkup(
      <YourDayDatePicker
        selection={{ mode: "range", start: "2026-10-20", end: "2026-10-27" }}
        onSelect={() => {}}
      />,
    );
    expect(html).not.toContain("max-sm:sr-only");
  });
});
