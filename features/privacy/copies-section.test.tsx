import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { CopiesSection } from "./copies-section";
import {
  COPIES_LIMITS,
  COPIES_MAIN_LIMIT,
  type CopiesInput,
  copiesView,
} from "./copies-view";

/** What a browser shows of the markup: tags out, entities back to characters. */
const textOf = (html: string): string =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const INPUT: CopiesInput = {
  mode: "personal",
  signedIn: true,
  tables: [
    { table: "oura_snapshots", rows: 12 },
    { table: "oura_connections", rows: 1 },
    { table: "twin_notes", rows: 0 },
  ],
  files: {
    stateDir: "$HOME/Library/Application Support/TwinLLM",
    scanDir: "data/vitronic",
    scansSealed: 1,
    scansPlain: 0,
    keyFile: "present",
    anchors: "missing",
    backups: 2,
    settingsFile: "present",
  },
};

const render = (input: CopiesInput): string =>
  renderToStaticMarkup(<CopiesSection view={copiesView(input)} />);

describe("Where your data lives (Customize · Privacy)", () => {
  const out = render(INPUT);
  const text = textOf(out);

  test("the heading and the three groups are there, in order", () => {
    expect(out).toContain('<h2 id="copies-heading"');
    const titles = [
      "Where your data lives",
      "In the database on this computer",
      "In files on this computer",
      "Beyond this app's folders",
    ];
    const places = titles.map((title) => text.indexOf(title));
    expect(places.every((place) => place >= 0)).toBe(true);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
  });

  test("every table keeps the same four columns", () => {
    const headings = [...out.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map((m) => m[1]);
    expect(headings).toEqual(
      Array.from({ length: 3 }, () => [
        "What",
        "Where",
        "Protected by",
        "How much",
      ]).flat(),
    );
  });

  test("the main limit is in sight, the others are folded", () => {
    const inSight = textOf(out.replace(/<details[\s\S]*?<\/details>/g, " "));
    expect(inSight).toContain(COPIES_MAIN_LIMIT);
    for (const limit of COPIES_LIMITS) {
      expect(text).toContain(limit);
      expect(inSight).not.toContain(limit);
    }
  });

  test("a line shows what, where, the encrypted fields and the count", () => {
    expect(text).toContain("Oura readings");
    expect(text).toContain("Table oura_snapshots");
    expect(text).toContain("Encrypted fields: summary, fhirBundle");
    expect(text).toContain("12 rows");
    expect(text).toMatch(/Checked and empty \(1\)\s+twin_notes/);
  });

  test("a backup is marked as a plain copy and nothing else is", () => {
    expect(out.match(/Plain copy\./g)?.length).toBe(1);
    expect(text).toContain("Database backups");
    expect(text).toContain("2 files");
    expect(text).toContain("Delete a backup once you no longer need it.");
  });

  test("the linked service's own copy is named", () => {
    expect(text).toContain("Oura's own copy");
    expect(text).toContain("This app cannot see, count or delete it");
  });

  test("not signed in: no table for the database, and the reason", () => {
    const signedOut = render({ ...INPUT, signedIn: false, tables: null });
    expect(textOf(signedOut)).toContain("Sign in to see what is stored for you.");
    expect(signedOut.match(/<table/g)?.length).toBe(2);
  });

  test("no value, no home folder name and no user id reach the page", () => {
    expect(out).not.toContain("/Users/");
    expect(out).not.toContain("tlenc1.");
  });
});
