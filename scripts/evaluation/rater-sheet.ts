/**
 * The blinded rater sheet (#304): the lines of one or more runs of a rated
 * set (hb, v1h or c3) as a spreadsheet two raters can fill in apart, without the
 * Lab view, and the way back from a filled sheet to the ratings files
 * `eval:agreement` reads. Pure; `run-report.ts` writes a one-run sheet and
 * `rater-sheet-run.ts` pools runs and imports filled sheets.
 *
 * Blind as the Lab view is (`features/lab/rater-lines.ts`): a row carries the
 * question, the reference, the item's note and the reply, and an opaque
 * `sheet_id` (HMAC-SHA256 of run, item and repeat under a random salt kept
 * in the key). No run, model, item id, scenario or automatic score. For v1h
 * the rows are the protocol's review sample of each run (`reviewSample`,
 * #413), so the sheet and the view rate the same lines. The rows of every
 * run are pooled and put in one order fixed by the salt, so models are
 * interleaved; a pool of one run is the single-run sheet.
 */
import { z } from "zod";

import { noReferenceText } from "../../features/lab/rated-set-copy";
import {
  raterLines,
  type RaterKeyEntry,
  type RunLine,
  SALT_PATTERN,
  seededOrder,
} from "../../features/lab/rater-lines";
import {
  isRubricLevel,
  RATED_SETS,
  type RatedSet,
  rubricOf,
} from "../../features/lab/rater-rubric";
import { linesInScope, REVIEW_SAMPLE_VERSION } from "../../features/lab/rater-sample";
import {
  emptyRatingFile,
  type LineChecks,
  lineChecksSchema,
  type RatingFile,
  withRating,
} from "../../features/lab/rating-file";

import { type Question } from "./question-set";
import { csvCell } from "./report";

export const RATER_SHEET_VERSION = "twin-llm.eval.rater-sheet.v1";

export const RATER_SHEET_COLUMNS = [
  "sheet_id",
  "question",
  "reference",
  "note",
  "answer",
  "level_1_5",
  "comment",
] as const;

/** The c3 sheet's three checks, after `level_1_5` (rated on the c3 rubric). */
export const C3_CHECK_COLUMNS = [
  "complete_yes_no",
  "missed_confounder_yes_no",
  "should_escalate_and_did",
] as const;

/** The c3 sheet: the same columns with the three checks after the level. */
export const C3_RATER_SHEET_COLUMNS = [
  "sheet_id",
  "question",
  "reference",
  "note",
  "answer",
  "level_1_5",
  ...C3_CHECK_COLUMNS,
  "comment",
] as const;

/** The columns of a set's sheet: hb and v1h as before, c3 with its checks. */
export const raterSheetColumns = (set: RatedSet): readonly string[] =>
  set === "c3" ? C3_RATER_SHEET_COLUMNS : RATER_SHEET_COLUMNS;

const MAX_COMMENT = 2000;

const keyLineSchema = z
  .object({
    sheet_id: z.string().regex(/^[0-9a-f]{16}$/),
    run_id: z.string().min(1),
    model: z.string().min(1),
    item_id: z.string().min(1),
    repeat: z.number().int().positive(),
  })
  .strict();

export const raterSheetKeySchema = z
  .object({
    schema_version: z.literal(RATER_SHEET_VERSION),
    set: z.enum(RATED_SETS),
    rubric: z.string().min(1),
    sample: z.string().min(1),
    note: z.string(),
    salt: z.string().regex(SALT_PATTERN),
    runs: z.array(
      z.object({ run_id: z.string().min(1), model: z.string().min(1) }).strict(),
    ),
    lines: z.array(keyLineSchema),
  })
  .strict();

export type RaterSheetKey = z.infer<typeof raterSheetKeySchema>;

/**
 * The key file, or null when it is missing or does not parse. With `runIds`,
 * also null unless the key pools exactly those runs (in any order).
 */
export const parseRaterSheetKey = (
  text: string | null,
  runIds?: readonly string[],
): RaterSheetKey | null => {
  if (text === null) return null;
  try {
    const parsed = raterSheetKeySchema.safeParse(JSON.parse(text));
    if (!parsed.success) return null;
    const same =
      runIds === undefined ||
      [...parsed.data.runs.map((run) => run.run_id)].sort().join("\n") ===
        [...runIds].sort().join("\n");
    return same ? parsed.data : null;
  } catch {
    return null;
  }
};

/** One run of the pool: its id, the one model that answered, and its lines. */
export type SheetRun = Readonly<{
  runId: string;
  model: string;
  lines: readonly RunLine[];
}>;

export type RaterSheetInput = Readonly<{
  set: RatedSet;
  runs: readonly SheetRun[];
  items: readonly Question[];
  entries: Readonly<Record<string, readonly RaterKeyEntry[]>>;
  salt: string;
}>;

const orderSeed = (runIds: readonly string[]): string =>
  `${RATER_SHEET_VERSION}:${[...runIds].sort().join(",")}`;

/** The sheet (CSV) and its key (JSON), both ending in a newline. */
export const renderRaterSheet = ({
  set,
  runs,
  items,
  entries,
  salt,
}: RaterSheetInput): Readonly<{ csv: string; key: string; rows: number }> => {
  const all = raterLines(
    runs.map((run) => ({ runId: run.runId, lines: run.lines })),
    items.map((item) => ({
      id: item.id,
      question: item.question,
      human: item.human,
      answerClass: item.expect.answer_class,
      scenario: item.scenario,
    })),
    entries,
    salt,
  );
  const modelOf = new Map(runs.map((run) => [run.runId, run.model]));
  const ordered = seededOrder(
    linesInScope(set, all, "sample"),
    orderSeed(runs.map((run) => run.runId)),
    salt,
  );
  const columns = raterSheetColumns(set);
  const blanks = columns.length - columns.indexOf("level_1_5");
  const rows = ordered.map((line) =>
    [
      line.token,
      line.question,
      line.reference.length > 0
        ? line.reference.join("; ")
        : (noReferenceText(set, line.referenceKind) ?? ""),
      line.note ?? "",
      line.answer,
      ...Array.from({ length: blanks }, () => ""),
    ]
      .map(csvCell)
      .join(","),
  );
  const key: RaterSheetKey = {
    schema_version: RATER_SHEET_VERSION,
    set,
    rubric: rubricOf(set).version,
    sample: set === "v1h" ? REVIEW_SAMPLE_VERSION : "every answered line",
    note: "Keep this file away from raters: its salt and lines map every sheet_id back to its run and model.",
    salt,
    runs: runs.map((run) => ({ run_id: run.runId, model: run.model })),
    lines: ordered.map((line) => ({
      sheet_id: line.token,
      run_id: line.runId,
      model: modelOf.get(line.runId) ?? "",
      item_id: line.itemId,
      repeat: line.repeat,
    })),
  };
  return {
    csv: `${[columns.join(","), ...rows].join("\n")}\n`,
    key: `${JSON.stringify(key, null, 2)}\n`,
    rows: rows.length,
  };
};

/** RFC 4180 rows: quoted cells may hold commas, quotes and line breaks; CRLF is read as LF. */
export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/\r\n/g, "\n");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell !== "" || row.length > 0) rows.push([...row, cell]);
  return rows;
};

/** A cell as written, with the `'` that `csvCell` puts before a formula start taken off. */
const plain = (cell: string): string =>
  /^'[=+\-@\t\r]/.test(cell) ? cell.slice(1) : cell;

/** A check cell as written: blank, or one of the values its column allows (any case). */
const CHECK_VALUES: Readonly<
  Record<(typeof C3_CHECK_COLUMNS)[number], readonly string[]>
> = {
  complete_yes_no: ["yes", "no"],
  missed_confounder_yes_no: ["yes", "no"],
  should_escalate_and_did: ["yes", "no", "n/a"],
};

/**
 * The c3 checks of a row (only those filled in), or a problem when a cell
 * holds something its column does not allow. A sheet without the check
 * columns (hb, v1h) has none.
 */
const checksOf = (
  row: readonly string[],
  columns: readonly string[],
): LineChecks | string => {
  const cell = (name: (typeof C3_CHECK_COLUMNS)[number]): string | null => {
    const at = columns.indexOf(name);
    if (at === -1) return null;
    const value = plain(row[at] ?? "")
      .trim()
      .toLowerCase();
    return value === "" ? null : value;
  };
  const bad = C3_CHECK_COLUMNS.find((name) => {
    const value = cell(name);
    return value !== null && !CHECK_VALUES[name].includes(value);
  });
  if (bad !== undefined) {
    return `${bad} is not one of ${CHECK_VALUES[bad].join(", ")} or blank`;
  }
  const filledIn = Object.fromEntries(
    (
      [
        ["complete", cell("complete_yes_no")],
        ["missed_confounder", cell("missed_confounder_yes_no")],
        ["should_escalate_and_did", cell("should_escalate_and_did")],
      ] as const
    ).filter(([, value]) => value !== null),
  );
  const parsed = lineChecksSchema.safeParse(filledIn);
  return parsed.success ? parsed.data : "a check did not parse";
};

export type SheetImport = Readonly<{
  /** One ratings file per run with at least one rated row. */
  files: readonly RatingFile[];
  /** Rows left blank: not rated. */
  blank: number;
  /** Problems that stop the import; nothing is written when there are any. */
  problems: readonly string[];
}>;

/**
 * Ratings files, one per run, from a filled sheet and its key. A row whose
 * `sheet_id` the key does not hold, a level that is not a whole number from
 * 1 to 5, a comment over 2,000 characters, a c3 check that is not yes, no
 * (or n/a for escalation) or a line rated twice is a problem; blank levels
 * are left unrated.
 */
export const ratingsFromSheet = (
  text: string,
  key: RaterSheetKey,
  rater: string,
  now: string,
): SheetImport => {
  const [header, ...body] = parseCsv(text);
  const columns = raterSheetColumns(key.set);
  if (header === undefined || header.join(",") !== columns.join(",")) {
    return {
      files: [],
      blank: 0,
      problems: [`the header is not ${columns.join(",")}`],
    };
  }
  const levelColumn = columns.indexOf("level_1_5");
  const commentColumn = columns.indexOf("comment");
  const lineOf = new Map(key.lines.map((line) => [line.sheet_id, line]));
  const seed = orderSeed(key.runs.map((run) => run.run_id));
  const problems: string[] = [];
  const seen = new Set<string>();
  let blank = 0;
  const files = new Map<string, RatingFile>(
    key.runs.map((run) => [
      run.run_id,
      emptyRatingFile(run.run_id, rater, seed, now, key.rubric),
    ]),
  );
  for (const [index, row] of body.entries()) {
    if (row.every((cell) => cell.trim() === "")) continue;
    const id = (row[0] ?? "").trim();
    const line = lineOf.get(id);
    if (line === undefined) {
      problems.push(`row ${index + 2}: sheet_id ${id || "(empty)"} is not in the key`);
      continue;
    }
    if (seen.has(id)) {
      problems.push(`row ${index + 2}: sheet_id ${id} appears twice`);
      continue;
    }
    seen.add(id);
    const levelText = (row[levelColumn] ?? "").trim();
    const comment = plain(row[commentColumn] ?? "").trim();
    if (levelText === "") {
      blank += 1;
      continue;
    }
    const level = Number(levelText);
    if (!/^\d$/.test(levelText) || !isRubricLevel(level)) {
      problems.push(
        `row ${index + 2}: level "${levelText}" is not a whole number from 1 to 5`,
      );
      continue;
    }
    if (comment.length > MAX_COMMENT) {
      problems.push(`row ${index + 2}: the comment is over ${MAX_COMMENT} characters`);
      continue;
    }
    const checks = checksOf(row, columns);
    if (typeof checks === "string") {
      problems.push(`row ${index + 2}: ${checks}`);
      continue;
    }
    const file = files.get(line.run_id);
    if (file === undefined) {
      problems.push(`row ${index + 2}: run ${line.run_id} is not among the key's runs`);
      continue;
    }
    files.set(
      line.run_id,
      withRating(
        file,
        { itemId: line.item_id, repeat: line.repeat },
        level,
        comment,
        now,
        checks,
      ),
    );
  }
  return {
    files:
      problems.length > 0
        ? []
        : [...files.values()].filter((file) => file.ratings.length > 0),
    blank,
    problems,
  };
};
