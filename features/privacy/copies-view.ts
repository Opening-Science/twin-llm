import { formatNumber } from "@/infrastructure/format-measure";
import { CHECKED_TABLES, type PersonalTable } from "@/infrastructure/personal-columns";

/**
 * "Where your data lives" on Customize · Privacy: one line per copy this app
 * knows of, with where it is, what protects it and how much there is. Built
 * from the list of personal tables (`personal-columns.ts`), a count of the
 * person's rows per table and a look at this app's own folders. Names and
 * counts only; no value is read. Pure: the counts come in as plain values.
 */

/** The limit that is always in sight, under the heading. */
export const COPIES_MAIN_LIMIT =
  "Copies made by other programs, such as Time Machine, iCloud Drive or a backup tool, aren't listed.";

/** What else this list cannot show; folded under the main limit. */
export const COPIES_LIMITS = [
  "Files you exported or downloaded, such as a thread saved as a PDF, aren't listed.",
  "What your paired phone holds isn't listed yet.",
  "A service you unlinked keeps its own copy. Only that service can delete it.",
  "The app's and the database's logs aren't listed.",
  "Rows still in plain text aren't counted here. The Encryption at rest check in Lab counts them.",
  "Nothing here shows that a deleted copy is gone.",
] as const;

export type CopiesMode = "personal" | "synthetic";

/** What one table holds, in plain words. */
type TableWords = Readonly<{
  what: string;
  /** A linked service whose own copy this row implies. */
  service?: string;
  /** Shown with the line, whatever the mode. */
  note?: string;
}>;

const SECOND_COPY = "A second copy, kept while the chat tables move.";

/**
 * Words for every table of `CHECKED_TABLES`. A table without words is still
 * listed, under its own name, so a new table can never be hidden by this map.
 */
export const TABLE_WORDS: Readonly<Record<string, TableWords>> = {
  conversations: { what: "Chat titles" },
  exchanges: { what: "Your questions in chats" },
  answers: { what: "Answers, with their reasoning, evidence and tool results" },
  thread_search_embeddings: { what: "The search index of your chats" },
  oura_snapshots: { what: "Oura readings" },
  whoop_snapshots: { what: "WHOOP readings" },
  subject_whoop_snapshots: { what: "WHOOP readings of another scanned person" },
  google_health_snapshots: { what: "Google Health readings" },
  vitronic_snapshots: { what: "Body scan measurements" },
  vitronic_subjects: { what: "People you scanned: label and consent note" },
  genome_reports: {
    what: "Genome reports",
    note: "Synthetic reports are not encrypted.",
  },
  personal_datasets: { what: "Imported files: name, hash and dates" },
  personal_observations: { what: "Imported measurements" },
  personal_clinical_records: { what: "Imported clinical records" },
  personal_tables: { what: "Imported tables: column names" },
  personal_table_chunks: { what: "Imported tables: rows" },
  personal_variants: { what: "Imported genome variants" },
  personal_routes: { what: "Imported routes" },
  twin_notes: { what: "Twin notes" },
  scheduled_tasks: { what: "Scheduled questions" },
  onboarding_profiles: { what: "Your answer at setup" },
  disclosure_events: {
    what: "The record of what left this computer",
    note: "Entries about synthetic data are not encrypted.",
  },
  oura_connections: { what: "Oura link: sign-in tokens", service: "Oura" },
  whoop_connections: { what: "WHOOP link: sign-in tokens", service: "WHOOP" },
  google_health_connections: {
    what: "Google Health link: sign-in tokens",
    service: "Google Health",
  },
  vitronic_connections: { what: "BodyLoop link: sign-in tokens", service: "BodyLoop" },
  subject_whoop_connections: {
    what: "WHOOP link of another scanned person: sign-in tokens",
    service: "WHOOP",
  },
  threads: { what: "Chat titles, second copy", note: SECOND_COPY },
  turns: { what: "Your questions in chats, second copy", note: SECOND_COPY },
  model_responses: { what: "Answers, second copy", note: SECOND_COPY },
};

export type TableRows = Readonly<{ table: string; rows: number }>;

/** Whether one of this app's own files or folders is there. */
export type Presence = "present" | "missing" | "unknown";

/** What a look at this app's own folders found. Counts are null when a folder could not be listed. */
export type CopyFiles = Readonly<{
  /** As shown: relative to the app, `$HOME/...`, never the home folder's name. */
  stateDir: string;
  scanDir: string;
  scansSealed: number | null;
  scansPlain: number | null;
  keyFile: Presence;
  anchors: Presence;
  backups: number | null;
  settingsFile: Presence;
}>;

export type CopiesInput = Readonly<{
  mode: CopiesMode;
  signedIn: boolean;
  /** The person's rows per table that exists; null when they could not be counted. */
  tables: readonly TableRows[] | null;
  files: CopyFiles;
}>;

export type CopyLine = Readonly<{
  key: string;
  what: string;
  where: string;
  protection: string;
  amount: string;
  note: string | null;
  /** A copy that is not encrypted where it should be. */
  plain: boolean;
}>;

export type CopyGroup = Readonly<{
  id: "database" | "files" | "beyond";
  title: string;
  intro: string;
  lines: readonly CopyLine[];
  /** Said in place of the lines, or after them. */
  remark: string | null;
  /** Tables that were checked and hold nothing for the person; folded. */
  empty: readonly string[];
}>;

export type CopiesView = Readonly<{ groups: readonly CopyGroup[] }>;

const NOT_COUNTED = "Not counted";
const WITH_YOUR_KEY = "Encrypted with the key your passphrase unlocks";
const SYNTHETIC_PLAIN = "Not encrypted: synthetic data";

const count = (value: number, one: string, many = `${one}s`): string =>
  `${formatNumber(value, 0)} ${value === 1 ? one : many}`;

const wordsOf = (table: string): TableWords => TABLE_WORDS[table] ?? { what: table };

/** Scan files in one person's folder, by how they are kept. Pure, for the store. */
export const countScanFiles = (
  names: readonly string[],
): Readonly<{ sealed: number; plain: number }> => ({
  sealed: names.filter((name) => /^[0-9a-f]{64}\.glb\.enc$/.test(name)).length,
  plain: names.filter((name) => /^[0-9a-f]{64}\.glb$/.test(name)).length,
});

const tableLine = (mode: CopiesMode, entry: PersonalTable, rows: number): CopyLine => {
  const words = wordsOf(entry.table);
  return {
    key: `table:${entry.table}`,
    what: words.what,
    where: `Table ${entry.table}`,
    protection:
      mode === "personal"
        ? `Encrypted fields: ${entry.sealed.join(", ")}`
        : SYNTHETIC_PLAIN,
    amount: count(rows, "row"),
    note: words.note ?? null,
    plain: false,
  };
};

const databaseGroup = (input: CopiesInput): CopyGroup => {
  const base = {
    id: "database",
    title: "In the database on this computer",
    intro:
      input.mode === "personal"
        ? "Only the fields named on each line are encrypted, with the key your passphrase unlocks. Others, such as ids and dates, aren't. A row saved before encryption was turned on may still be in plain text."
        : "This install holds synthetic data only, so nothing is encrypted.",
    empty: [],
  } as const;
  if (!input.signedIn) {
    return { ...base, lines: [], remark: "Sign in to see what is stored for you." };
  }
  if (input.tables === null) {
    return {
      ...base,
      lines: [],
      remark: "The tables couldn't be counted just now. Try again later.",
    };
  }
  const rowsOf = new Map(input.tables.map((each) => [each.table, each.rows]));
  const present = CHECKED_TABLES.filter((entry) => rowsOf.has(entry.table));
  const held = present.filter((entry) => (rowsOf.get(entry.table) ?? 0) > 0);
  const empty = present.filter((entry) => (rowsOf.get(entry.table) ?? 0) === 0);
  const lines = held.map((entry) =>
    tableLine(input.mode, entry, rowsOf.get(entry.table) ?? 0),
  );
  return {
    ...base,
    lines,
    remark: held.length === 0 ? "Nothing is stored for you yet." : null,
    empty: empty.map((entry) => entry.table),
  };
};

const presenceWords = (presence: Presence, there: string, notThere: string): string =>
  presence === "present"
    ? there
    : presence === "missing"
      ? notThere
      : "Could not be read";

const filesAmount = (value: number | null): string =>
  value === null ? "Could not be read" : count(value, "file");

const scanLines = (input: CopiesInput): readonly CopyLine[] => {
  const { files, mode } = input;
  const what = "Body scan shapes";
  const where = `${files.scanDir}, one folder per person`;
  if (!input.signedIn) return [];
  if (mode === "synthetic") {
    return [
      {
        key: "files:scans",
        what,
        where,
        protection: SYNTHETIC_PLAIN,
        amount: filesAmount(
          files.scansPlain === null || files.scansSealed === null
            ? null
            : files.scansPlain + files.scansSealed,
        ),
        note: null,
        plain: false,
      },
    ];
  }
  const sealed: CopyLine = {
    key: "files:scans",
    what,
    where,
    protection: WITH_YOUR_KEY,
    amount: filesAmount(files.scansSealed),
    note: null,
    plain: false,
  };
  return files.scansPlain !== null && files.scansPlain > 0
    ? [
        sealed,
        {
          key: "files:scans-plain",
          what: "Body scan shapes that are not encrypted yet",
          where,
          protection: "Not encrypted",
          amount: filesAmount(files.scansPlain),
          note: "To encrypt them, stop TwinLLM and follow the encryption steps in the runbook.",
          plain: true,
        },
      ]
    : [sealed];
};

const filesGroup = (input: CopiesInput): CopyGroup => {
  const { files, mode } = input;
  const backups = files.backups ?? 0;
  const lines: readonly CopyLine[] = [
    ...scanLines(input),
    {
      key: "files:database",
      what: "The database's own files, with its change log",
      where: `Where your database server keeps them. On this install the recommended setup would put them in ${files.stateDir}/pg`,
      protection:
        mode === "personal"
          ? "The encrypted fields stay encrypted in these files; the rest is readable by your user account"
          : SYNTHETIC_PLAIN,
      amount: NOT_COUNTED,
      note: "Holds everything in the table above.",
      plain: false,
    },
    {
      key: "files:backups",
      what: "Database backups",
      where: `${files.stateDir}/backups`,
      protection:
        mode === "personal"
          ? "Not encrypted by this app. A backup made before your data was encrypted holds it in plain text"
          : SYNTHETIC_PLAIN,
      amount: filesAmount(files.backups),
      note: backups > 0 ? "Delete a backup once you no longer need it." : null,
      plain: mode === "personal" && backups > 0,
    },
    {
      key: "files:key",
      what: "Your key file",
      where: `${files.stateDir}/vault`,
      protection:
        "Holds your data key, locked under your passphrase and again under your recovery code. No health data",
      amount:
        mode === "synthetic"
          ? "Not used with synthetic data"
          : presenceWords(files.keyFile, "Present", "Not set up yet"),
      note: null,
      plain: false,
    },
    {
      key: "files:anchors",
      what: "The signing key and the signed checkpoints of the record",
      where: `${files.stateDir}/anchor`,
      protection: "No health data: a signing key and hashes of the record",
      amount: presenceWords(files.anchors, "Present", "None yet"),
      note: null,
      plain: false,
    },
    {
      key: "files:settings",
      what: "The settings file",
      where: ".env.local in the app's folder",
      protection:
        "Not encrypted. Holds the database password and the secrets of linked services. No health data",
      amount: presenceWords(files.settingsFile, "Present", "Not present"),
      note: null,
      plain: false,
    },
  ];
  return {
    id: "files",
    title: "In files on this computer",
    intro:
      "Each is meant to be readable by your user account only; the Lab page checks that.",
    lines,
    remark: null,
    empty: [],
  };
};

const servicesOf = (tables: readonly TableRows[] | null): readonly string[] | null => {
  if (tables === null) return null;
  const linked = tables
    .filter((each) => each.rows > 0)
    .flatMap((each) => {
      const service = wordsOf(each.table).service;
      return service === undefined ? [] : [service];
    });
  return [...new Set(linked)];
};

const beyondGroup = (input: CopiesInput): CopyGroup => {
  const services = input.signedIn ? servicesOf(input.tables) : [];
  const serviceLines = (services ?? []).map((service): CopyLine => ({
    key: `service:${service}`,
    what: `${service}'s own copy`,
    where: `${service}'s servers`,
    protection: `Held by ${service} under its own terms. TwinLLM can't see, count or delete it`,
    amount: NOT_COUNTED,
    note: null,
    plain: false,
  }));
  return {
    id: "beyond",
    title: "Beyond this app's folders",
    intro: "Copies TwinLLM knows about but doesn't hold.",
    lines: [
      ...serviceLines,
      {
        key: "browser:your-day",
        what: "Your chart choices on Your Day",
        where: "This browser's storage for this site",
        protection:
          "Not encrypted. Forgotten when you lock your data or unlink a wearable",
        amount: NOT_COUNTED,
        note: null,
        plain: false,
      },
    ],
    remark:
      services === null
        ? "Linked services couldn't be read just now. Try again later."
        : services.length === 0 && input.signedIn
          ? "No service is linked."
          : null,
    empty: [],
  };
};

export const copiesView = (input: CopiesInput): CopiesView => ({
  groups: [databaseGroup(input), filesGroup(input), beyondGroup(input)],
});
