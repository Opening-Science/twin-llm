import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { YourDayDatePicker } from "./your-day-date-picker";

const shown = (html: string) => html.replace(/<[^>]*>/g, "");

describe("the date button", () => {
  test("names the whole date, and only its year goes on a phone", () => {
    const html = renderToStaticMarkup(
      <YourDayDatePicker
        selection={{ mode: "day", day: "2026-10-27" }}
        onSelect={() => {}}
      />,
    );
    expect(shown(html)).toContain("Tue 27 Oct 2026");
    expect(html).toContain('<span class="max-sm:sr-only"> 2026</span>');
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
