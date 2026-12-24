import { z } from "zod";

import { TWIN_FOCUS_ORGANS } from "@/packages/anatomy/twin-focus";
import { GBD_LOCAL_ATTRIBUTION } from "@/packages/gbd-local/constants";
import { GBD_ATTRIBUTION_LINE } from "@/packages/gbd-mcp/constants";

/**
 * The shared shape of the health map (~/Developer/plans/health-map-plan.md).
 * Everything the twin knows about a person sits in one map of dots and links;
 * a screen or a model only ever opens the small part that fits the question.
 *
 * Four rules hold for every link: it says where it came from (`sources`,
 * never empty), it carries a date (`at`), it says how sure it is
 * (`confidence`), and a model can suggest it but only the person accepts it
 * (`suggestedBy`, `accepted`). An unaccepted link is never used in an answer.
 */

export const LINK_KINDS = ["measured", "research", "population", "person"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];

export const MAP_VIEWS = ["daily", "body", "genes", "population"] as const;
export type MapView = (typeof MAP_VIEWS)[number];

/** A view opens with at most this many dots, so it stays readable. */
export const MAX_OPEN_DOTS = 12;
/** A screen never draws more than this many dots at once. */
export const MAX_DRAWN_DOTS = 50;

/** A calendar date, YYYY-MM-DD, that exists. */
const isoDate = z.iso.date();

const plainText = (max: number) => z.string().trim().min(1).max(max);

const code = z
  .object({
    /**
     * LOINC, SNOMED, RxNorm or rsID. GBD causes and risks use the agreed names
     * `urn:twinllm:ihme-gbd:cause_id` and `urn:twinllm:ihme-gbd:rei_id`.
     */
    system: plainText(40),
    code: plainText(80),
  })
  .strict();

export const mapDot = z
  .object({
    id: plainText(80),
    /** Plain words, as a person would say them. */
    label: plainText(80),
    /**
     * Other everyday names for this dot ("recovery" for heart rate
     * variability), so a question in plain words finds it. Optional; coded
     * dots also get the names in `everyday-names.ts`.
     */
    alsoCalled: z.array(plainText(60)).max(12).optional(),
    views: z.array(z.enum(MAP_VIEWS)).min(1),
    codes: z.array(code),
    /** The twin's organ key, so the body can light it up. */
    organ: z.enum(TWIN_FOCUS_ORGANS).nullable(),
    /**
     * Set when the person added this dot themselves, such as an event they
     * logged. It is a detail of the dot, not a link: a link to it needs
     * something measured to say.
     */
    addedByPerson: z
      .object({
        at: isoDate,
        window: z.object({ start: isoDate, end: isoDate }).strict().nullable(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type MapDot = z.infer<typeof mapDot>;

/**
 * The forms a source's `ref` may take: a web address, a DOI, the person's own
 * data as `record:<table>:<id>`, or `person:<YYYY-MM-DD>` for something they
 * added. Anything else is refused, so free text cannot pass as a source.
 */
const SOURCE_REF_FORMS: readonly RegExp[] = [
  /^https?:\/\/[^\s/]+\.[^\s]+$/,
  /^(?:doi:)?10\.\d{4,9}\/\S+$/,
  /^record:[a-z0-9_-]+:\S+$/,
  /^person:\d{4}-\d{2}-\d{2}$/,
];

export const isSourceRef = (ref: string): boolean =>
  SOURCE_REF_FORMS.some((form) => form.test(ref));

export const mapSource = z
  .object({
    label: plainText(200),
    ref: plainText(500).refine(isSourceRef, {
      message: "a source ref is a URL, a DOI, record:<table>:<id> or person:<date>",
    }),
  })
  .strict();
export type MapSource = z.infer<typeof mapSource>;

/**
 * The two GBD attribution lines a population link may carry: the local store
 * (GBD 2023, preferred) and the remote server (GBD 2021). No other release.
 */
const GBD_ATTRIBUTIONS: readonly string[] = [GBD_LOCAL_ATTRIBUTION, GBD_ATTRIBUTION_LINE];

/**
 * Words a next step may not use: it says what to look at or ask, never a
 * treatment, a diagnosis or a cause.
 */
const NOT_A_NEXT_STEP =
  /\b(?:treat\w*|diagnos\w*|prescri\w*|doses?|dosage|medication\w*|cure[sd]?|causes?|caused|leads? to|because)\b/i;

export const isPlainNextStep = (text: string): boolean => !NOT_A_NEXT_STEP.test(text);

export const nextStep = z
  .object({
    /** One plain sentence: what to look at or ask next. */
    text: plainText(300).refine(isPlainNextStep, {
      message:
        "a next step says what to look at or ask, never a treatment, diagnosis or cause",
    }),
    sources: z.array(mapSource),
    /** True when nothing backs it yet: it is shown as an open question. */
    openQuestion: z.boolean(),
  })
  .strict()
  .refine((next) => next.openQuestion || next.sources.length > 0, {
    message: "a next step needs a source, or is marked as an open question",
    path: ["sources"],
  });
export type NextStep = z.infer<typeof nextStep>;

export const mapLink = z
  .object({
    id: plainText(80),
    /** For measured links the order carries no meaning: "seen together". */
    from: plainText(80),
    to: plainText(80),
    kind: z.enum(LINK_KINDS),
    /** False for everything a model suggests, until the person accepts it. */
    accepted: z.boolean(),
    /** The model that suggested the link, or null. Kept after acceptance. */
    suggestedBy: plainText(120).nullable(),
    /** One plain sentence, never a cause unless the source shows one. */
    text: plainText(400),
    sources: z.array(mapSource).min(1, "a link needs at least one source"),
    /** The date the link was made, or its source's date. */
    at: isoDate,
    /** The period the data behind it covers, or null. */
    window: z.object({ start: isoDate, end: isoDate }).strict().nullable(),
    confidence: z
      .object({ level: z.enum(["low", "medium", "high"]), reason: plainText(300) })
      .strict(),
    /**
     * How much, in words with its numbers, from the source: "38 minutes
     * shorter (12 days against 29)". Null when the data has no size.
     */
    size: plainText(200).nullable().optional(),
    /** What to look at or ask next, or null. */
    next: nextStep.nullable().optional(),
  })
  .strict()
  .refine((link) => link.from !== link.to, {
    message: "a link joins two different dots",
    path: ["to"],
  })
  .refine((link) => link.window === null || link.window.start <= link.window.end, {
    message: "the window ends before it starts",
    path: ["window"],
  })
  .refine((link) => link.kind !== "person" || link.suggestedBy === null, {
    message: "a link the person added was not suggested by a model",
    path: ["suggestedBy"],
  })
  .refine((link) => link.kind !== "population" || link.suggestedBy === null, {
    message: "a model never suggests a population link",
    path: ["suggestedBy"],
  })
  .refine(
    (link) =>
      link.kind !== "population" ||
      link.sources.some((s) => GBD_ATTRIBUTIONS.some((line) => s.label.includes(line))),
    {
      message: `a population link carries the GBD attribution: "${GBD_LOCAL_ATTRIBUTION}" or "${GBD_ATTRIBUTION_LINE}"`,
      path: ["sources"],
    },
  );
export type MapLink = z.infer<typeof mapLink>;

export const healthMap = z
  .object({
    dots: z.array(mapDot),
    links: z.array(mapLink),
  })
  .strict()
  .superRefine((map, ctx) => {
    for (const problem of mapProblems(map))
      ctx.addIssue({ code: "custom", message: problem });
  });
export type HealthMap = z.infer<typeof healthMap>;

const duplicates = (ids: readonly string[]): string[] => [
  ...new Set(ids.filter((id, i) => ids.indexOf(id) !== i)),
];

/**
 * What is wrong with a map as a whole, beyond each dot and link on its own:
 * unique ids, links that end on dots in the map, and population links kept
 * apart from the person's own dots. Empty when the map is sound.
 */
export const mapProblems = (
  map: Readonly<{ dots: readonly MapDot[]; links: readonly MapLink[] }>,
): string[] => {
  const dots = new Map(map.dots.map((dot) => [dot.id, dot]));
  const problems = [
    ...duplicates(map.dots.map((dot) => dot.id)).map(
      (id) => `two dots share the id "${id}"`,
    ),
    ...duplicates(map.links.map((link) => link.id)).map(
      (id) => `two links share the id "${id}"`,
    ),
  ];
  for (const link of map.links) {
    for (const end of [link.from, link.to]) {
      const dot = dots.get(end);
      if (dot === undefined) {
        problems.push(`link "${link.id}" ends on "${end}", which is not in the map`);
      } else if (link.kind === "population" && !dot.views.includes("population")) {
        problems.push(
          `population link "${link.id}" ends on "${end}", which is not in the population view`,
        );
      } else if (
        link.kind !== "population" &&
        dot.views.length === 1 &&
        dot.views[0] === "population"
      ) {
        problems.push(
          `link "${link.id}" joins the population-only dot "${end}"; population figures are about groups`,
        );
      }
    }
  }
  return problems;
};

/** The links an answer may use: only those the person has accepted. */
export const usableLinks = (links: readonly MapLink[]): MapLink[] =>
  links.filter((link) => link.accepted);
