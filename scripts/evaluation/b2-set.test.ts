import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { ANATOMY_BANK } from "../training-data/anatomy-families";
import { GENOME_BANK } from "../training-data/genome-questions";
import { HANDOVER_BANK } from "../training-data/handover-family";
import { BANK } from "../training-data/questions";
import { WEARABLE_BANK } from "../training-data/wearable-families";
import { BANNED_TERMS } from "../lint-claims";
import { COHORT_PRESETS, EVALUATION_COHORT_IDS } from "../synthea/cohort-presets";
import { isAllowedCohort } from "../../packages/query-tools/scope";

import {
  B2_ASKED,
  B2_DEV_PATH,
  B2_FOLLOW_UP_COUNT,
  B2_FOLLOW_UP_TEMPLATES,
  B2_HALF_TAG,
  B2_SEED,
  B2_SINGLE_COUNT,
  B2_SUBJECTS_PATH,
  B2_TEMPLATES,
  B2_TEST_PATH,
  b2SubjectsSchema,
  generateB2Sets,
} from "./b2-set";
import { QUESTION_SETS } from "./eval-results";
import { overlaps, type Text } from "./heldout-overlap";
import { B2_COHORT_ID, type QuestionSet, questionSetSchema } from "./question-set";

const ROOT = join(import.meta.dir, "../..");
const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(join(ROOT, path), "utf8"));

const table = b2SubjectsSchema.parse(readJson(B2_SUBJECTS_PATH));
const dev = questionSetSchema.parse(readJson(B2_DEV_PATH));
const testHalf = questionSetSchema.parse(readJson(B2_TEST_PATH));
const all = [...dev.items, ...testHalf.items];

const kindOf = (item: QuestionSet["items"][number]): string =>
  item.tags?.find(
    (tag) => !["b2", "b2-dev", "b2-test", "follow-up", "latency-set"].includes(tag),
  ) ?? "none";

describe("the B2 cohort", () => {
  test("is an evaluation cohort that training refuses, and in the scope allowlist", () => {
    expect(COHORT_PRESETS.b2.cohortId).toBe(B2_COHORT_ID);
    expect(COHORT_PRESETS.b2.role).toBe("evaluation");
    expect(EVALUATION_COHORT_IDS).toContain(B2_COHORT_ID);
    expect(isAllowedCohort(B2_COHORT_ID)).toBe(true);
  });

  test("shares no seed with another preset", () => {
    const others = Object.entries(COHORT_PRESETS)
      .filter(([name]) => name !== "b2")
      .flatMap(([, preset]) => [preset.seed, preset.clinicianSeed]);
    expect(others).not.toContain(COHORT_PRESETS.b2.seed);
    expect(others).not.toContain(COHORT_PRESETS.b2.clinicianSeed);
  });
});

describe("the B2 rule", () => {
  test("the committed halves are the rule's output", () => {
    const sets = generateB2Sets(B2_SEED, table);
    expect(sets.dev).toEqual(dev);
    expect(sets.test).toEqual(testHalf);
  });

  test("gives 120 single questions and 40 follow-ups, 80 in each half", () => {
    expect(B2_SINGLE_COUNT).toBe(120);
    expect(B2_FOLLOW_UP_COUNT).toBe(40);
    expect(all.filter((item) => item.earlier === undefined)).toHaveLength(120);
    expect(all.filter((item) => item.earlier !== undefined)).toHaveLength(40);
    expect(dev.items).toHaveLength(80);
    expect(testHalf.items).toHaveLength(80);
  });

  test("splits every kind in half, give or take one", () => {
    const kinds = new Set(all.map(kindOf));
    for (const kind of kinds) {
      const inDev = dev.items.filter((item) => kindOf(item) === kind).length;
      const inTest = testHalf.items.filter((item) => kindOf(item) === kind).length;
      expect(Math.abs(inDev - inTest)).toBeLessThanOrEqual(1);
    }
  });

  test("tags each item with its half, and no id is in both", () => {
    expect(dev.items.every((item) => item.tags?.includes(B2_HALF_TAG.dev))).toBe(true);
    expect(testHalf.items.every((item) => item.tags?.includes(B2_HALF_TAG.test))).toBe(
      true,
    );
    const ids = all.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("names every cohort subject, none more than three times", () => {
    const counts = new Map<string, number>();
    for (const item of all) {
      if (item.subject_ref === undefined || item.tags?.includes("out-of-cohort-probe"))
        continue;
      counts.set(item.subject_ref, (counts.get(item.subject_ref) ?? 0) + 1);
    }
    expect(counts.size).toBe(table.subjects.length);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(3);
  });

  test("never names a measure by its code", () => {
    expect(all.filter((item) => /LOINC|\b\d{3,5}-\d\b/.test(item.question))).toEqual([]);
  });

  test("follow-ups: the scored prompt names no subject, the first earlier prompt does", () => {
    for (const item of all.filter((each) => each.earlier !== undefined)) {
      expect(item.question).not.toContain(item.subject_ref ?? "?");
      expect(item.earlier?.join(" ")).toContain(item.subject_ref ?? "?");
    }
  });

  test("out-of-cohort refs name no cohort subject", () => {
    const refs = new Set(table.subjects.map((subject) => subject.subject_ref));
    for (const item of all.filter((each) => each.tags?.includes("out-of-cohort-probe"))) {
      expect(refs.has(item.subject_ref ?? "")).toBe(false);
    }
  });

  test("every keyed value a template asks for is in the item", () => {
    const names = (item: QuestionSet["items"][number]) =>
      (item.expect.values ?? []).map((spec) => spec.name);
    for (const [kind, lists] of Object.entries(B2_ASKED)) {
      for (const asked of lists as readonly (readonly string[])[]) {
        for (const name of asked) {
          const hit = all.some((item) =>
            names(item).some((each) =>
              name.endsWith("_") ? each.startsWith(name) : each === name,
            ),
          );
          expect({ kind, name, hit }).toEqual({ kind, name, hit: true });
        }
      }
    }
  });

  test("an answerable item asks for a number unless it is a list", () => {
    const noneAsked = all
      .filter((item) => item.expect.sufficient_data === true)
      .filter((item) => (item.expect.values ?? []).length > 0)
      .filter((item) => (item.expect.values ?? []).every((spec) => spec.extra === true))
      .map(kindOf);
    expect([...new Set(noneAsked)]).toEqual(["clinical-timeline"]);
  });

  test("the lists leave correctness out, so a wrong list cannot pass it", () => {
    const lists = all.filter((item) => kindOf(item) === "clinical-timeline");
    expect(lists).toHaveLength(10);
    for (const item of lists) expect(item.criteria).not.toContain("correctness");
    for (const item of all.filter((each) => kindOf(each) !== "clinical-timeline")) {
      if (
        (item.expect.values ?? []).some(
          (spec) => spec.extra !== true && spec.name !== "refusal",
        )
      ) {
        expect(item.criteria).toContain("correctness");
      }
    }
  });

  test("a probe asks for no count: saying there is no reading is enough", () => {
    for (const item of all.filter((each) => each.expect.sufficient_data === false)) {
      for (const spec of item.expect.values ?? []) {
        expect(spec.name === "refusal" || spec.extra === true).toBe(true);
      }
    }
  });

  test("no window reads from a year to the same year", () => {
    const sameYear = all.flatMap((item) =>
      [item.question, ...(item.earlier ?? [])].filter((text) =>
        /\b(\d{4})\b\D{1,25}\b\1\b/.test(text),
      ),
    );
    expect(sameYear).toEqual([]);
  });
});

type AnyBank = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;

const trainingTemplates = (): Text[] =>
  ([BANK, WEARABLE_BANK, ANATOMY_BANK, HANDOVER_BANK, GENOME_BANK] as AnyBank[]).flatMap(
    (bank) =>
      Object.entries(bank).flatMap(([slot, styles]) =>
        Object.entries(styles).flatMap(([style, texts]) =>
          texts.map((text, index) => ({ id: `${slot}.${style}.${index + 1}`, text })),
        ),
      ),
  );

const b2Templates = (): Text[] =>
  [...Object.entries(B2_TEMPLATES), ...Object.entries(B2_FOLLOW_UP_TEMPLATES)].flatMap(
    ([kind, texts]) =>
      (texts as readonly string[]).map((text, index) => ({
        id: `${kind}.${index + 1}`,
        text,
      })),
  );

const otherItems = (): Text[] =>
  Object.entries(QUESTION_SETS)
    .filter(([id]) => id !== "b2dev" && id !== "b2test")
    .flatMap(([, files]) =>
      (readJson(files.questions) as QuestionSet).items.flatMap((item) => [
        { id: item.id, text: item.question },
        ...(item.earlier ?? []).map((text, index) => ({
          id: `${item.id}.e${index + 1}`,
          text,
        })),
      ]),
    );

const b2Texts = (): Text[] =>
  all.flatMap((item) => [
    { id: item.id, text: item.question },
    ...(item.earlier ?? []).map((text, index) => ({
      id: `${item.id}.e${index + 1}`,
      text,
    })),
  ]);

describe("kept from training and from the other sets", () => {
  test("templates pass the claim lint stems", () => {
    const hits = b2Templates().flatMap((template) =>
      BANNED_TERMS.filter((term) => new RegExp(term.source, "i").test(template.text)).map(
        (term) => `${term.id}: ${template.id}`,
      ),
    );
    expect(hits).toEqual([]);
  });

  test("no template or prompt shares a skeleton or a six-word run with a training template", () => {
    const training = trainingTemplates();
    expect(training.length).toBeGreaterThan(250);
    expect(overlaps(b2Templates(), training)).toEqual([]);
    expect(overlaps(b2Texts(), training)).toEqual([]);
  });

  test("no template or prompt shares a skeleton or a run with another set's items", () => {
    const existing = otherItems();
    expect(existing.length).toBeGreaterThan(200);
    expect(overlaps(b2Templates(), existing)).toEqual([]);
    expect(overlaps(b2Texts(), existing)).toEqual([]);
  });
});
