import { describe, expect, test } from "bun:test";

import { CHECKED_TABLES } from "@/infrastructure/personal-columns";

import {
  COPIES_LIMITS,
  COPIES_MAIN_LIMIT,
  type CopiesInput,
  copiesView,
  type CopyFiles,
  countScanFiles,
  TABLE_WORDS,
} from "./copies-view";

const SHA = "a".repeat(64);

const FILES: CopyFiles = {
  stateDir: "$HOME/Library/Application Support/TwinLLM",
  scanDir: "data/vitronic",
  scansSealed: 2,
  scansPlain: 0,
  keyFile: "present",
  anchors: "present",
  backups: 0,
  settingsFile: "present",
};

const input = (over: Partial<CopiesInput> = {}): CopiesInput => ({
  mode: "personal",
  signedIn: true,
  tables: [
    { table: "oura_snapshots", rows: 1204 },
    { table: "oura_connections", rows: 1 },
    { table: "twin_notes", rows: 0 },
  ],
  files: FILES,
  ...over,
});

const group = (view: ReturnType<typeof copiesView>, id: string) => {
  const found = view.groups.find((each) => each.id === id);
  if (found === undefined) throw new Error(`no group ${id}`);
  return found;
};

describe("where your data lives: the view", () => {
  test("every personal table and every chat copy has plain words", () => {
    const missing = CHECKED_TABLES.map((entry) => entry.table).filter(
      (table) => TABLE_WORDS[table] === undefined,
    );
    expect(missing).toEqual([]);
  });

  test("three groups, always in the same order", () => {
    expect(copiesView(input()).groups.map((each) => each.id)).toEqual([
      "database",
      "files",
      "beyond",
    ]);
  });

  test("a table with rows is a line: words, table name, encrypted fields, grouped count", () => {
    const [line] = group(copiesView(input()), "database").lines;
    expect(line).toEqual({
      key: "table:oura_snapshots",
      what: "Oura readings",
      where: "Table oura_snapshots",
      protection: "Encrypted fields: summary, fhirBundle",
      amount: "1,204 rows",
      note: null,
      plain: false,
    });
  });

  test("an empty table is named as checked and empty, not listed as a copy", () => {
    const database = group(copiesView(input()), "database");
    expect(database.lines.map((line) => line.key)).toEqual([
      "table:oura_snapshots",
      "table:oura_connections",
    ]);
    expect(database.empty).toEqual(["twin_notes"]);
    expect(database.remark).toBeNull();
  });

  test("one row is 'row', and lines follow the order of the tables list", () => {
    const database = group(
      copiesView(
        input({
          tables: [
            { table: "twin_notes", rows: 1 },
            { table: "conversations", rows: 3 },
          ],
        }),
      ),
      "database",
    );
    expect(database.lines.map((line) => [line.what, line.amount])).toEqual([
      ["Chat titles", "3 rows"],
      ["Twin notes", "1 row"],
    ]);
  });

  test("a table outside the list of personal tables never reaches the view", () => {
    const database = group(
      copiesView(input({ tables: [{ table: "not_a_personal_table", rows: 5 }] })),
      "database",
    );
    expect(database.lines).toEqual([]);
    expect(database.remark).toBe("Nothing is stored for you yet.");
  });

  test("with personal data, the intro says what may still be plain", () => {
    expect(group(copiesView(input()), "database").intro).toContain(
      "A row saved before encryption was turned on may still be in plain text.",
    );
    // Never "your data is encrypted": ids and dates are not.
    expect(group(copiesView(input()), "database").intro).toStartWith(
      "Only the fields named on each line are encrypted",
    );
  });

  test("synthetic data is said to be plain, table by table", () => {
    const database = group(copiesView(input({ mode: "synthetic" })), "database");
    expect(database.lines.map((line) => line.protection)).toEqual([
      "Not encrypted: synthetic data",
      "Not encrypted: synthetic data",
    ]);
    expect(database.intro).toContain("synthetic data only");
  });

  test("the notes of scoped tables travel with their lines", () => {
    const database = group(
      copiesView(
        input({
          tables: [
            { table: "genome_reports", rows: 2 },
            { table: "threads", rows: 4 },
          ],
        }),
      ),
      "database",
    );
    expect(database.lines.map((line) => line.note)).toEqual([
      "Synthetic reports are not encrypted.",
      "A second copy, kept while the chat tables move.",
    ]);
  });

  test("not signed in: no table line and no scan line", () => {
    const view = copiesView(input({ signedIn: false, tables: null }));
    expect(group(view, "database").lines).toEqual([]);
    expect(group(view, "database").remark).toBe("Sign in to see what is stored for you.");
    expect(group(view, "files").lines.map((line) => line.key)).not.toContain(
      "files:scans",
    );
    expect(group(view, "beyond").remark).toBeNull();
  });

  test("a failed count is said, not shown as nothing", () => {
    const view = copiesView(input({ tables: null }));
    expect(group(view, "database").remark).toBe(
      "The tables couldn't be counted just now. Try again later.",
    );
    expect(group(view, "beyond").remark).toBe(
      "Linked services couldn't be read just now. Try again later.",
    );
  });

  test("the files group names each folder under the state folder as shown", () => {
    const files = group(copiesView(input()), "files");
    expect(files.lines.map((line) => [line.key, line.where, line.amount])).toEqual([
      ["files:scans", "data/vitronic, one folder per person", "2 files"],
      [
        "files:database",
        "Where your database server keeps them. On this install the recommended setup would put them in $HOME/Library/Application Support/TwinLLM/pg",
        "Not counted",
      ],
      ["files:backups", "$HOME/Library/Application Support/TwinLLM/backups", "0 files"],
      ["files:key", "$HOME/Library/Application Support/TwinLLM/vault", "Present"],
      ["files:anchors", "$HOME/Library/Application Support/TwinLLM/anchor", "Present"],
      ["files:settings", ".env.local in the app's folder", "Present"],
    ]);
    expect(files.lines.some((line) => line.plain)).toBe(false);
  });

  test("a backup in personal mode is marked as a plain copy, with what to do", () => {
    const files = group(copiesView(input({ files: { ...FILES, backups: 1 } })), "files");
    const backups = files.lines.find((line) => line.key === "files:backups");
    expect(backups?.plain).toBe(true);
    expect(backups?.amount).toBe("1 file");
    expect(backups?.protection).toContain("plain text");
    expect(backups?.note).toBe("Delete a backup once you no longer need it.");
  });

  test("a synthetic backup is counted but not marked", () => {
    const files = group(
      copiesView(input({ mode: "synthetic", files: { ...FILES, backups: 3 } })),
      "files",
    );
    const backups = files.lines.find((line) => line.key === "files:backups");
    expect(backups?.plain).toBe(false);
    expect(backups?.amount).toBe("3 files");
  });

  test("a scan file that is not encrypted in personal mode gets its own marked line", () => {
    const files = group(
      copiesView(input({ files: { ...FILES, scansPlain: 1 } })),
      "files",
    );
    const plain = files.lines.find((line) => line.key === "files:scans-plain");
    expect(plain?.plain).toBe(true);
    expect(plain?.amount).toBe("1 file");
    expect(files.lines.find((line) => line.key === "files:scans")?.amount).toBe(
      "2 files",
    );
  });

  test("synthetic scans are one line, plain by design", () => {
    const files = group(
      copiesView(
        input({ mode: "synthetic", files: { ...FILES, scansSealed: 0, scansPlain: 4 } }),
      ),
      "files",
    );
    const scans = files.lines.filter((line) => line.key.startsWith("files:scans"));
    expect(scans.map((line) => [line.amount, line.protection, line.plain])).toEqual([
      ["4 files", "Not encrypted: synthetic data", false],
    ]);
    expect(files.lines.find((line) => line.key === "files:key")?.amount).toBe(
      "Not used with synthetic data",
    );
  });

  test("a folder that could not be listed says so", () => {
    const files = group(
      copiesView(
        input({
          files: {
            ...FILES,
            scansSealed: null,
            scansPlain: null,
            backups: null,
            keyFile: "unknown",
            anchors: "missing",
            settingsFile: "missing",
          },
        }),
      ),
      "files",
    );
    expect(files.lines.map((line) => line.amount)).toEqual([
      "Could not be read",
      "Not counted",
      "Could not be read",
      "Could not be read",
      "None yet",
      "Not present",
    ]);
    expect(files.lines.some((line) => line.plain)).toBe(false);
  });

  test("each linked service is named once, as a copy this app cannot see", () => {
    const beyond = group(
      copiesView(
        input({
          tables: [
            { table: "whoop_connections", rows: 1 },
            { table: "subject_whoop_connections", rows: 2 },
            { table: "vitronic_connections", rows: 1 },
            { table: "google_health_connections", rows: 0 },
          ],
        }),
      ),
      "beyond",
    );
    expect(beyond.lines.map((line) => line.what)).toEqual([
      "WHOOP's own copy",
      "BodyLoop's own copy",
      "Your chart choices on Your Day",
    ]);
    expect(beyond.lines[0]?.protection).toBe(
      "Held by WHOOP under its own terms. TwinLLM can't see, count or delete it",
    );
    expect(beyond.remark).toBeNull();
  });

  test("no linked service is said in words", () => {
    const beyond = group(copiesView(input({ tables: [] })), "beyond");
    expect(beyond.lines.map((line) => line.key)).toEqual(["browser:your-day"]);
    expect(beyond.remark).toBe("No service is linked.");
  });

  test("scan files are told apart by name; other names are not counted", () => {
    expect(
      countScanFiles([
        `${SHA}.glb.enc`,
        `${SHA}.glb`,
        `${SHA}.glb.enc.123.tmp`,
        ".DS_Store",
        "notes.glb",
      ]),
    ).toEqual({ sealed: 1, plain: 1 });
  });

  test("the limits name what is outside this list", () => {
    const all = [COPIES_MAIN_LIMIT, ...COPIES_LIMITS].join(" ");
    for (const word of [
      "Time Machine",
      "Encryption at rest",
      "exported",
      "paired phone",
      "unlinked",
      "logs",
      "deleted",
    ]) {
      expect(all).toContain(word);
    }
  });
});
