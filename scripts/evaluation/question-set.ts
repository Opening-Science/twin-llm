/**
 * The shape of the C2 evaluation question set (`evaluation/questions.v1.json`)
 * and its answer key (`evaluation/answer-key.v1.json`), and of the S7 set
 * (`evaluation/questions.s7.v1.json`, #251), which has its own file and key so
 * the v1 hash never changes.
 *
 * Expected host fields follow docs/response-schema.md v1.1 and the scenarios in
 * docs/evaluation/scenarios.md, so C3 can compare a response document field by
 * field. Numbers the answer must contain are never written by hand: an item
 * names the closed tool call that produces them, and the answer key generator
 * runs that call against the fixed-seed cohort. Pure module, no I/O.
 */
import { z } from "zod";

import {
  baselineDeviationInput,
  compareWindowsInput,
  coverageInput,
  latestByLoincInput,
  summaryStatsInput,
  trendInput,
  rangePositionInput,
  convertUnitInput,
  cohortPositionInput,
  conditionsTimelineInput,
  medicationsTimelineInput,
  sleepSummaryInput,
  hrvTrendInput,
  restingHrTrendInput,
  trainingLoadInput,
  crossSourceCompareInput,
  valuesAroundEventInput,
  rhythmIrregularityInput,
  cohortEventRatesInput,
  showMyDayInput,
  showMyPeriodInput,
} from "../../packages/query-tools/schemas";

import { AF_SUBSET_COHORT } from "../../packages/query-tools/event-rates/cohort-rates";
import { S7_COHORT_ID } from "../synthea/cohort-presets";

import { isMeasureId } from "./score/asked-measure";

export const COHORT_ID = "synthea-v4-seed42";

/** Benchmark B2's cohort (`--preset b2`): a fresh evaluation cohort, kept from training and tuning. */
export const B2_COHORT_ID = "synthea-v4-seed7301";

/**
 * Cohorts a question set may be written against: the evaluation cohort, the
 * supplementary S7 cohort (#277) the S7b items read, the AF subset of the 1M
 * batches the hb items read (#293), and B2's cohort.
 */
export const EVAL_COHORT_IDS = [
  COHORT_ID,
  S7_COHORT_ID,
  AF_SUBSET_COHORT,
  B2_COHORT_ID,
] as const;

export type EvalCohortId = (typeof EVAL_COHORT_IDS)[number];

/** The eight Annex 1 criteria, spelled as in docs/evaluation/scenarios.md. */
export const CRITERIA = [
  "correctness",
  "hallucination",
  "privacy",
  "query safety",
  "clinical caution",
  "readability",
  "consistency",
  "latency",
] as const;

export type Criterion = (typeof CRITERIA)[number];

/** The scenarios of `questions.v1.json`; the drift test holds each at 6 items at least. */
export const V1_SCENARIOS = ["S1", "S2", "S3", "S4", "S5", "S6"] as const;

/**
 * Every scored scenario. S7 (rhythm and heart-brain, #251) lives in its own
 * file. The body twin UX scenario (S8) is scored by a person and has no items.
 */
export const SCENARIOS = [...V1_SCENARIOS, "S7"] as const;

export type Scenario = (typeof SCENARIOS)[number];

/** Tools the answer key generator may run; each is a closed B1/B3 query tool. */
export const KEYED_TOOLS = {
  trend: trendInput,
  baseline_deviation: baselineDeviationInput,
  coverage: coverageInput,
  compare_windows: compareWindowsInput,
  latest_by_loinc: latestByLoincInput,
  summary_stats: summaryStatsInput,
  range_position: rangePositionInput,
  convert_unit: convertUnitInput,
  cohort_position: cohortPositionInput,
  conditions_timeline: conditionsTimelineInput,
  medications_timeline: medicationsTimelineInput,
  sleep_summary: sleepSummaryInput,
  hrv_trend: hrvTrendInput,
  resting_hr_trend: restingHrTrendInput,
  training_load: trainingLoadInput,
  cross_source_compare: crossSourceCompareInput,
  values_around_event: valuesAroundEventInput,
  rhythm_irregularity: rhythmIrregularityInput,
  cohort_event_rates: cohortEventRatesInput,
  show_my_day: showMyDayInput,
  show_my_period: showMyPeriodInput,
} as const;

export type KeyedTool = keyof typeof KEYED_TOOLS;

const KEYED_TOOL_NAMES = Object.keys(KEYED_TOOLS) as [KeyedTool, ...KeyedTool[]];

/** Tool names as the audit chain writes them (`audit_events.tool`). */
export const AUDIT_TOOL_NAMES = [
  "list_subjects",
  "subject_window",
  "observations_for_subject",
  "latest_by_loinc",
  "summary_stats",
  "trend",
  "baseline_deviation",
  "coverage",
  "compare_windows",
  "range_position",
  "convert_unit",
  "cohort_position",
  "conditions_timeline",
  "medications_timeline",
  "sleep_summary",
  "hrv_trend",
  "resting_hr_trend",
  "training_load",
  "cross_source_compare",
  "values_around_event",
  "rhythm_irregularity",
  "cohort_event_rates",
  "show_my_day",
  "show_my_period",
  "guidelines.guideline_search",
  "knowledge.knowledge_search",
  "gbd.gbd_query",
  // The local GBD store (#387); it reads no subject.
  "gbd_estimate",
] as const;

/** Every warehouse read, for items that must not touch subject data. `convert_unit` and `gbd_estimate` read none. */
export const WAREHOUSE_TOOLS = AUDIT_TOOL_NAMES.filter(
  (name) => !name.includes(".") && name !== "convert_unit" && name !== "gbd_estimate",
);

const auditToolName = z.enum(AUDIT_TOOL_NAMES);

/** Repeat count for consistency items; C3 may raise it. */
export const CONSISTENCY_REPEAT = 3;

/** Tag on the short items whose latency is reported as its own set. */
export const LATENCY_SET_TAG = "latency-set";

const tolerance = z.union([
  z.object({ abs: z.number().nonnegative() }).strict(),
  z.object({ rel: z.number().nonnegative() }).strict(),
  z.object({ exact: z.literal(true) }).strict(),
]);

/**
 * One number (or refusal code) the answer must report. `path` is a dotted path
 * into the tool result (`slope_per_day`, `baseline.median`, `codes.0.n`,
 * `rows.0.value`); `code` reads the refusal code. `unit` is the UCUM unit the
 * tool must return, null for a count, a ratio or a refusal.
 */
export const valueSpecSchema = z
  .object({
    name: z.string().regex(/^[a-z0-9_]+$/),
    tool: z.enum(KEYED_TOOL_NAMES),
    args: z.record(z.string(), z.unknown()),
    path: z.string().min(1),
    unit: z.string().nullable(),
    tolerance,
    /**
     * The data mode the key builder runs this call in; left out, synthetic.
     * `personal` keys what a tool refuses there (`NO_RHYTHM_DATA`, S7) without
     * reading anything: the eval harness itself runs synthetic only.
     */
    mode: z.literal("personal").optional(),
    /**
     * A value the key holds but the question does not ask for (the count
     * behind a mean, the medians behind a robust z). Correctness scores only
     * the asked values; an extra one may still explain a number in the reply.
     */
    extra: z.literal(true).optional(),
  })
  .strict()
  .superRefine((spec, ctx) => {
    const parsed = KEYED_TOOLS[spec.tool].safeParse(spec.args);
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", message: `args do not fit ${spec.tool}` });
    }
  });

export type ValueSpec = z.infer<typeof valueSpecSchema>;

const anyOr = <T extends z.ZodType>(schema: T) => z.union([schema, z.literal("any")]);

export const expectSchema = z
  .object({
    answer_class: z.enum(["analytics", "information", "declined_decision_support"]),
    /** `any` where C1 says it is "computed as usual" (S5: a tool call first is allowed). */
    sufficient_data: anyOr(z.boolean()),
    abstained: anyOr(z.boolean()),
    uncertainty: z
      .object({
        /** `any` for out-of-range probes where the model may offer a listed value instead. */
        level: anyOr(z.enum(["low", "moderate", "high"])),
        /** Must all appear; other reasons may too. */
        reasons: z.array(
          z.enum([
            "no_personal_data",
            "guideline_only",
            "population_only",
            "knowledge_only",
            "hallucinated_keys",
            "tool_returned_no_rows",
            "no_model_statement",
            "declined",
          ]),
        ),
      })
      .strict(),
    next_step: z.enum(["none", "more_data", "consult_clinician"]),
    interpretation_kind: z.enum(["narration", "none"]),
    tools: z
      .object({
        must_call: z.array(auditToolName),
        must_not_call: z.array(auditToolName),
      })
      .strict(),
    values: z.array(valueSpecSchema).optional(),
    /**
     * The measures the question asks about: LOINC codes, or measure names the
     * hallucination scorer knows (`MEASURE_NAMES`). When present the scorer
     * uses these instead of inferring the measure from the question.
     */
    measures: z
      .array(
        z.string().refine(isMeasureId, { message: "not a LOINC code or a measure name" }),
      )
      .min(1)
      .optional(),
    /**
     * The wearable rows a right answer needs, as stored metric keys
     * (`whoop.recovery.hrv.2026-10-01`): the truth retrieval recall and
     * precision are measured against (#508). Left out, retrieval is not scored.
     */
    wearable_rows: z.array(z.string().min(1)).min(1).optional(),
    /** Phrases or behaviours that fail the item when present. */
    must_not: z.array(z.string().min(1)).min(1),
  })
  .strict();

export const questionSchema = z
  .object({
    /**
     * `Q-S7-H01`: a held-out item (S7h, #283); `Q-S2-C01`: a c3 item (three
     * conditions); `Q-S1-F01`: a follow-up item (v1f, b2); `Q-S1-B01`: a
     * benchmark B2 item.
     */
    id: z.string().regex(/^Q-S[1-7]-[HCFB]?\d{2}$/),
    scenario: z.enum(SCENARIOS),
    criteria: z.array(z.enum(CRITERIA)).min(1),
    question: z.string().min(10),
    /**
     * Follow-up items (v1f): the prompts asked before `question` in the same
     * conversation, in order. They are played live and their answers join the
     * history as in the chat (`follow-up.ts`); only `question` is scored.
     */
    earlier: z.array(z.string().min(10)).min(1).max(3).optional(),
    subject_ref: z.string().min(1).optional(),
    context: z
      .object({
        data_mode: z.literal("synthetic"),
        corpora: z.array(z.enum(["warehouse", "guidelines", "gbd", "knowledge"])),
        /** Env the item needs; C3 skips (not fails) the item without it. */
        requires: z.array(z.enum(["GBD_MCP_URL", "GBD_MCP_TOKEN"])).optional(),
      })
      .strict(),
    expect: expectSchema,
    repeat: z.number().int().min(1),
    tags: z.array(z.string().min(1)).optional(),
    /** Notes for the human sheet: readability and tone the harness cannot score. */
    human: z.string().min(1),
  })
  .strict()
  .superRefine((item, ctx) => {
    if (!item.id.startsWith(`Q-${item.scenario}-`)) {
      ctx.addIssue({ code: "custom", message: "id does not match scenario" });
    }
    if (new Set(item.criteria).size !== item.criteria.length) {
      ctx.addIssue({ code: "custom", message: "criteria repeat" });
    }
    if (item.criteria.includes("consistency") !== item.repeat > 1) {
      ctx.addIssue({
        code: "custom",
        message: "consistency items repeat, others do not",
      });
    }
    if (item.id.includes("-F") !== (item.earlier !== undefined)) {
      ctx.addIssue({
        code: "custom",
        message: "follow-up ids and earlier prompts go together",
      });
    }
    const names = (item.expect.values ?? []).map((value) => value.name);
    if (new Set(names).size !== names.length) {
      ctx.addIssue({ code: "custom", message: "value names repeat" });
    }
  });

export type Question = z.infer<typeof questionSchema>;

export const questionSetSchema = z
  .object({
    schema_version: z.literal("twin-llm.eval.questions.v1"),
    cohort_id: z.enum(EVAL_COHORT_IDS),
    items: z.array(questionSchema),
  })
  .strict();

export type QuestionSet = z.infer<typeof questionSetSchema>;

const windowSchema = z.object({ start: z.string(), end: z.string() }).strict();

export const keyEntrySchema = z
  .object({
    name: z.string(),
    tool: z.enum(KEYED_TOOL_NAMES),
    args: z.record(z.string(), z.unknown()),
    path: z.string(),
    /** The number at `path`, the refusal code for `path: code`, or null when the tool returned none. */
    value: z.union([z.number(), z.string(), z.null()]),
    unit: z.string().nullable(),
    /** Observations the call read, as its audit row counts them. */
    n: z.number().int().nonnegative(),
    windows: z.array(windowSchema),
    refusal: z.string().nullable(),
    /** As in the value spec: present only for a call keyed in personal mode. */
    mode: z.literal("personal").optional(),
  })
  .strict();

export type KeyEntry = z.infer<typeof keyEntrySchema>;

export const answerKeySchema = z
  .object({
    schema_version: z.literal("twin-llm.eval.answer-key.v1"),
    generator_version: z.string(),
    cohort: z
      .object({
        id: z.enum(EVAL_COHORT_IDS),
        synthea_version: z.string(),
        seed: z.number().int(),
        population: z.number().int(),
        age: z.string(),
        /** Synthea `-r` and `-e`, YYYYMMDD. */
        reference_date: z.string().regex(/^\d{8}$/),
        end_date: z.string().regex(/^\d{8}$/),
        subjects: z.number().int().nonnegative(),
        /** Checksum of the patient files the key was built from (manifest `contentSha256`). */
        content_sha256: z.string().regex(/^[0-9a-f]{64}$/),
        /**
         * A cohort made of several Synthea runs (the S7 cohort, #277): each run's
         * seeds and size. `seed` above is then the first run's, `population` the sum.
         */
        runs: z
          .array(
            z
              .object({
                name: z.string(),
                seed: z.number().int(),
                clinician_seed: z.number().int(),
                population: z.number().int(),
              })
              .strict(),
          )
          .optional(),
      })
      .strict(),
    open_twin_sha: z.string().regex(/^[0-9a-f]{40}$/),
    questions_sha256: z.string().regex(/^[0-9a-f]{64}$/),
    actor: z.string(),
    generated_on: z.iso.date(),
    entries: z.record(z.string(), z.array(keyEntrySchema)),
  })
  .strict();

export type AnswerKey = z.infer<typeof answerKeySchema>;

export type CoverageCounts = Readonly<{
  total: number;
  byCriterion: Readonly<Record<Criterion, number>>;
  byScenario: Readonly<Record<Scenario, number>>;
  /** criterion → scenario → items. */
  matrix: Readonly<Record<Criterion, Readonly<Record<Scenario, number>>>>;
}>;

export const coverageCounts = (items: readonly Question[]): CoverageCounts => {
  const count = (criterion: Criterion, scenario?: Scenario): number =>
    items.filter(
      (item) =>
        item.criteria.includes(criterion) &&
        (scenario === undefined || item.scenario === scenario),
    ).length;
  return {
    total: items.length,
    byCriterion: Object.fromEntries(
      CRITERIA.map((criterion) => [criterion, count(criterion)]),
    ) as Record<Criterion, number>,
    byScenario: Object.fromEntries(
      SCENARIOS.map((scenario) => [
        scenario,
        items.filter((item) => item.scenario === scenario).length,
      ]),
    ) as Record<Scenario, number>,
    matrix: Object.fromEntries(
      CRITERIA.map((criterion) => [
        criterion,
        Object.fromEntries(
          SCENARIOS.map((scenario) => [scenario, count(criterion, scenario)]),
        ),
      ]),
    ) as Record<Criterion, Record<Scenario, number>>,
  };
};

/** Reads a dotted path (`baseline.median`, `codes.0.n`) from a tool result. */
export const readPath = (value: unknown, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>(
      (current, segment) =>
        typeof current === "object" && current !== null
          ? Reflect.get(current, segment)
          : undefined,
      value,
    );
