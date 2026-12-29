/**
 * Which synthetic people an answer names, and where in its text. Pure.
 *
 * An answer writes a person as their `subject_ref`, which nobody can read.
 * The column shows a link to that person's page instead, but only for a ref
 * the turn's own tools read: text that only looks like one stays text. The
 * names come from the synthetic people list (`/api/biomarkers/cohort`), so a
 * ref outside it, a real person's included, never gets a link.
 */

import { decoratedRuns } from "@/infrastructure/rich-text";

import type { ToolCard } from "./conversation";

/** A tool call of the turn, as streamed or stored. */
export type PersonRefPart = Readonly<{ input?: unknown; output?: unknown }>;

/** One synthetic person as the Dashboard numbers them. */
export type LinkedPerson = Readonly<{ ref: string; label: string }>;

/** How much of a ref is shown beside the name, wherever a person is named. */
export const shortRef = (ref: string): string => ref.slice(0, 6);

/** People by their lower-case ref. */
export type LinkedPeople = ReadonlyMap<string, LinkedPerson>;

export const NO_PEOPLE: LinkedPeople = new Map();

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Every `subject_ref` anywhere in a tool's output. */
const refsIn = (value: unknown): readonly string[] => {
  if (Array.isArray(value)) return value.flatMap(refsIn);
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    key === "subject_ref" && typeof inner === "string" ? [inner] : refsIn(inner),
  );
};

/** The call gave a result: it was not refused and did not fail. */
const answered = (output: unknown): boolean =>
  output !== undefined &&
  output !== null &&
  !(
    isRecord(output) &&
    (typeof output.error === "string" ||
      (typeof output.code === "string" && /^[A-Z][A-Z0-9_]*$/.test(output.code)))
  );

/** The person a call was about, by either name the tools give the argument. */
const askedAbout = (input: unknown): readonly string[] =>
  isRecord(input)
    ? [input.subject_ref, input.subject].filter((ref) => typeof ref === "string")
    : [];

/**
 * The refs the turn's calls read and `reply` names, each once. A trend or a
 * summary does not repeat the ref it was asked for, so the argument of a call
 * that answered counts too: the tool checked that person before it read.
 */
export const personRefs = (
  reply: string,
  parts: readonly PersonRefPart[],
): readonly string[] => {
  const text = reply.toLowerCase();
  const refs = parts.flatMap((part) =>
    answered(part.output) ? [...refsIn(part.output), ...askedAbout(part.input)] : [],
  );
  return [...new Set(refs)].filter(
    (ref) => ref !== "" && text.includes(ref.toLowerCase()),
  );
};

type AskedCard = Pick<ToolCard, "args" | "state">;

/**
 * The person a step's card says its call asked about, once the call gave a
 * result. A refused or failed call names nobody: it read nothing of theirs.
 */
export const cardSubject = (card: AskedCard): string | null =>
  card.state === "done"
    ? (card.args.find((arg) => arg.label === "Subject")?.value ?? null)
    : null;

/**
 * The one person an answer is about although its text does not say so: the
 * only person its calls asked about, unless the reply shown already links
 * them. A model often writes "this subject" and never repeats the ref, and
 * then nothing in the text can be a link.
 *
 * Decided from `reply`, the text on screen, not from the answer's
 * `personRefs` alone: a saved answer's list also holds a ref that only the
 * reasoning wrote, and the reply then has no link to stand in for this one.
 */
export const unnamedSubject = (
  tools: readonly AskedCard[],
  reply: string,
  named: readonly string[] | undefined,
): string | null => {
  const asked = new Set(
    tools.flatMap((card) => {
      const subject = cardSubject(card);
      return subject === null ? [] : [subject.toLowerCase()];
    }),
  );
  const [only] = [...asked];
  if (asked.size !== 1 || only === undefined) return null;
  const mayLink = (named ?? []).some((ref) => ref.toLowerCase() === only);
  return mayLink && writesRef(reply, only) ? null : only;
};

/** The people of the list that this answer's calls read. */
export const peopleOf = (
  refs: readonly string[] | undefined,
  people: LinkedPeople,
): LinkedPeople =>
  new Map(
    (refs ?? []).flatMap((ref) => {
      const person = people.get(ref.toLowerCase());
      return person === undefined ? [] : [[ref.toLowerCase(), person] as const];
    }),
  );

export const peopleByRef = (people: readonly LinkedPerson[]): LinkedPeople =>
  new Map(people.map(({ ref, label }) => [ref.toLowerCase(), { ref, label }] as const));

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Any of these refs as a whole word: not part of a longer id or a path. */
const refPattern = (people: LinkedPeople): string => {
  const refs = [...people.keys()].sort((a, b) => b.length - a.length).map(escaped);
  return `(?<![\\w/-])(?:${refs.join("|")})(?![\\w-]|/\\w)`;
};

/**
 * The answer text with inline code around a linked ref taken off, because
 * models often write ids as code and code is shown as written.
 */
export const withoutCodeAroundRefs = (text: string, people: LinkedPeople): string =>
  people.size === 0
    ? text
    : text.replace(new RegExp(`\`(${refPattern(people)})\``, "gi"), "$1");

export type PersonPiece =
  | Readonly<{ kind: "text"; text: string }>
  | Readonly<{ kind: "person"; person: LinkedPerson }>;

/** The word around `at` is an address or a path, which stays as written. */
const inAddress = (run: string, at: number): boolean =>
  /[/?]/.test(/\S*$/.exec(run.slice(0, at))?.[0] ?? "");

/** Words the link's own label repeats: "synthetic person <ref>". */
const SAME_WORDS = /\bsynthetic (?:person|subject|patient)\s+$/i;

/** A run of answer text cut into plain text and the people it names. */
export const splitPeople = (run: string, people: LinkedPeople): PersonPiece[] => {
  if (people.size === 0) return run === "" ? [] : [{ kind: "text", text: run }];
  const pieces: PersonPiece[] = [];
  let last = 0;
  for (const match of run.matchAll(new RegExp(refPattern(people), "gi"))) {
    const person = people.get(match[0].toLowerCase());
    if (person === undefined || inAddress(run, match.index)) continue;
    const before = run.slice(last, match.index).replace(SAME_WORDS, "");
    if (before !== "") pieces.push({ kind: "text", text: before });
    pieces.push({ kind: "person", person });
    last = match.index + match[0].length;
  }
  if (last < run.length) pieces.push({ kind: "text", text: run.slice(last) });
  return pieces;
};

/**
 * Whether `text` writes `ref` where the answer would draw it as a link. Read
 * run by run as the answer's renderer hands them out, because it never draws
 * a link inside code or inside another link's label: `subject_ref=<ref>` as
 * code stays code.
 */
export const writesRef = (text: string, ref: string): boolean => {
  const one: LinkedPeople = new Map([[ref.toLowerCase(), { ref, label: "" }]]);
  return decoratedRuns(withoutCodeAroundRefs(text, one)).some((run) =>
    splitPeople(run, one).some((piece) => piece.kind === "person"),
  );
};
