import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { AccessSection } from "./access-section";
import { ACCESS_LIMITS, accessView } from "./access-view";

const WHEN = new Date(Date.UTC(2026, 11, 20, 10, 0));

/** What a browser shows of the markup: tags out, entities back to characters. */
const textOf = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

describe("Who read your data (Customize · Privacy)", () => {
  const out = renderToStaticMarkup(
    <AccessSection
      view={accessView(
        [
          {
            tool: "personal.read.dashboard-page",
            events: 3,
            rows: 21,
            first: WHEN,
            last: WHEN,
          },
          { tool: "vault.unlock", events: 1, rows: 0, first: WHEN, last: WHEN },
        ],
        [{ seq: 4n, ts: WHEN, tool: "personal.read.dashboard-page", rowCount: 7 }],
      )}
    />,
  );

  test("every column is kept", () => {
    const headings = [...out.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(headings).toEqual([
      "Event",
      "Who",
      "Kind",
      "Times",
      "Rows",
      "First (UTC)",
      "Last (UTC)",
    ]);
  });

  test("each kind of event is one row, in plain words", () => {
    expect(out).toContain('<th scope="row">Dashboard</th>');
    expect(out).toContain('<th scope="row">Unlocked</th>');
    expect(out).toContain("Whoever entered the passphrase");
  });

  test("what the record cannot show is printed with it", () => {
    const text = textOf(out);
    for (const limit of ACCESS_LIMITS) expect(text).toContain(limit);
  });

  test("the list says how many of all events it shows", () => {
    expect(textOf(out)).toContain("The latest 1 of 4 events.");
  });

  test("the limits are printed even when nothing is recorded", () => {
    const empty = textOf(
      renderToStaticMarkup(<AccessSection view={accessView([], [])} />),
    );
    expect(empty).toContain("Nothing has been recorded for you yet.");
    for (const limit of ACCESS_LIMITS) expect(empty).toContain(limit);
  });
});
