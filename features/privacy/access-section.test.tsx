import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { AccessSection } from "./access-section";
import {
  ACCESS_INCOGNITO_NOTE,
  ACCESS_LIMITS,
  ACCESS_MAIN_LIMIT,
  accessView,
} from "./access-view";

const WHEN = new Date(Date.UTC(2026, 11, 20, 10, 0));

/** What a browser shows of the markup: tags out, entities back to characters. */
const textOf = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

/** What is read without opening a fold. */
const inSight = (html: string): string =>
  textOf(html.replace(/<details[\s\S]*?<\/details>/g, " "));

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

  test("the main limit is in sight, the others are folded", () => {
    expect(inSight(out)).toContain(ACCESS_MAIN_LIMIT);
    for (const limit of ACCESS_LIMITS) {
      expect(textOf(out)).toContain(limit);
      expect(inSight(out)).not.toContain(limit);
    }
  });

  test("what an incognito chat leaves here is in sight", () => {
    expect(inSight(out)).toContain(ACCESS_INCOGNITO_NOTE);
  });

  test("five kinds of event are in sight, the others are folded and counted", () => {
    const many = renderToStaticMarkup(
      <AccessSection
        view={accessView(
          Array.from({ length: 8 }, (_, index) => ({
            tool: `digital-twin.part${index}`,
            events: 1,
            rows: 1,
            first: WHEN,
            last: WHEN,
          })),
          [],
        )}
      />,
    );
    expect(inSight(many).match(/Digital twin page: part\d/g)).toHaveLength(5);
    expect(textOf(many).match(/Digital twin page: part\d/g)).toHaveLength(8);
    expect(textOf(many)).toContain("More kinds of event (3): read");
    expect(textOf(out)).not.toContain("More kinds of event");
  });

  test("the list says how many of all events it shows", () => {
    expect(textOf(out)).toContain("The latest 1 of 4 events.");
  });

  test("an event's name may break anywhere, its time never does", () => {
    expect(out).toMatch(/<span class="break-all">[a-z0-9._-]+<\/span>/);
    expect(out).toMatch(/<span class="whitespace-nowrap">[^<]*UTC<\/span>/);
  });

  test("a latest event without a row count says nothing about rows", () => {
    const tool = "wearable.sources.bodyloop";
    const text = textOf(
      renderToStaticMarkup(
        <AccessSection
          view={accessView(
            [{ tool, events: 1, rows: 0, first: WHEN, last: WHEN }],
            [{ seq: 1n, ts: WHEN, tool, rowCount: 0 }],
          )}
        />,
      ),
    );
    expect(text).toContain("Wearable summary, used in a chat or on a page: BodyLoop");
    expect(text).not.toContain("rows:");
    expect(textOf(out)).toContain("rows: 7");
  });

  test("the limits are there even when nothing is recorded", () => {
    const empty = textOf(
      renderToStaticMarkup(<AccessSection view={accessView([], [])} />),
    );
    expect(empty).toContain("Nothing has been recorded for you yet.");
    expect(empty).toContain(ACCESS_MAIN_LIMIT);
    for (const limit of ACCESS_LIMITS) expect(empty).toContain(limit);
  });
});
