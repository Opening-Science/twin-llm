import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  type CohortDeps,
  createCohortListHandler,
} from "@/features/digital-twin/biomarkers/cohort-handler";
import { loadCohortPeople } from "@/features/digital-twin/biomarkers/cohort-client";

import type { ChatView } from "@/infrastructure/chat-view";

import { ViewFigure } from "./answer-views";
import type { TurnState } from "./conversation";
import { NumberText } from "./number-text";
import { PersonLinksValue, PersonText, wantsPeople } from "./person-link";
import {
  peopleByRef,
  personRefs,
  type PersonRefPart,
  splitPeople,
  withoutCodeAroundRefs,
} from "./person-links";
import { type StoredAnswerRow, savedAnswer } from "./saved-answer";

/** Synthetic refs only; no person's data. */
const ANN = "080b069b-5108-46b6-ecef-6aacd3b9ef3f";
const BEN = "29bbf012-1111-4222-8333-444455556666";
const STRANGER = "deadbeef-1111-4222-8333-444455556666";

const PEOPLE = peopleByRef([
  { ref: ANN, label: "Synthetic person 1" },
  { ref: BEN, label: "Synthetic person 2" },
]);

const rows = (ref: string): PersonRefPart => ({
  input: { subject_ref: ref, loinc: "4548-4" },
  output: { rows: [{ subject_ref: ref, loinc: "4548-4", value: 5.4 }] },
});

const answerHtml = (
  text: string,
  refs: readonly string[] | undefined,
  { people = PEOPLE, newTab = false } = {},
) =>
  renderToStaticMarkup(
    createElement(
      PersonLinksValue,
      { value: { people, newTab } },
      createElement(NumberText, {
        text,
        sources: [{ text: "5.4", start: 0, end: 3, toolCallId: "call-1", rowIndex: 0 }],
        citeSources: [],
        personRefs: refs,
        prefix: "p",
        cardIds: ["call-1"],
        onPress: () => undefined,
      }),
    ),
  );

const links = (html: string): number => html.split("<a ").length - 1;

describe("the people an answer's calls read", () => {
  test("a ref in a result, and the argument of a call that answered", () => {
    expect(personRefs(`About ${ANN}.`, [rows(ANN)])).toEqual([ANN]);
    const trend = { input: { subject_ref: ANN }, output: { slope: 0.1, n: 12 } };
    expect(personRefs(`About ${ANN}.`, [trend])).toEqual([ANN]);
    const view = { input: { subject: ANN }, output: { kind: "chart.timeseries" } };
    expect(personRefs(`About ${ANN}.`, [view])).toEqual([ANN]);
    const listed = { input: {}, output: { subjects: [{ subject_ref: BEN }] } };
    expect(personRefs(`About ${BEN}.`, [listed])).toEqual([BEN]);
  });

  test("a record tool's echoed clinical code is no refusal", () => {
    const timeline = {
      input: { subject_ref: ANN },
      output: { subject_ref: ANN, code: "38341003", n: 1 },
    };
    expect(personRefs(ANN, [timeline])).toEqual([ANN]);
  });

  test("not a ref only the text holds, nor one the reply never names", () => {
    expect(personRefs(`About ${STRANGER}.`, [rows(ANN)])).toEqual([]);
    expect(personRefs("No person here.", [rows(ANN)])).toEqual([]);
    expect(personRefs(`About ${ANN}.`, [])).toEqual([]);
  });

  test("not from a call that was refused, failed or never came back", () => {
    const input = { subject_ref: ANN };
    for (const output of [
      { code: "SUBJECT_SCOPE_VIOLATION", error: "subject_ref is not in this scope" },
      { code: "NO_ROWS" },
      { error: "query-tool-failed" },
      undefined,
      null,
    ]) {
      expect(personRefs(ANN, [{ input, output }])).toEqual([]);
    }
  });
});

describe("the link in the answer", () => {
  test("names the person as the Dashboard does and opens their page", () => {
    const html = answerHtml(`For ${ANN}, HbA1c was 5.4 %.`, [ANN]);
    expect(html).toContain("Synthetic person 1");
    expect(html).toContain("080b06");
    expect(html).toContain(`href="/customize/data/cohort/subjects/${ANN}"`);
    expect(html).toContain(`title="${ANN}"`);
    expect(links(html)).toBe(1);
    // The sourced number beside it is still a button.
    expect(html).toContain("compare-number-link");
  });

  test("in bold, in inline code, in a table and in any case", () => {
    for (const text of [
      `**${ANN}** is fine`,
      `\`${ANN}\` is fine`,
      `| Person | HbA1c |\n| --- | --- |\n| ${ANN} | 5.4 |`,
      `Person ${ANN.toUpperCase()}`,
      `subject_ref=${ANN}, LOINC 4548-4`,
      `[${ANN}]`,
    ]) {
      const html = answerHtml(text, [ANN]);
      expect(links(html)).toBe(1);
      expect(html).not.toContain("<code");
    }
  });

  test("none for a ref the calls did not read, or outside the synthetic list", () => {
    expect(links(answerHtml(`Compare ${BEN}`, [ANN]))).toBe(0);
    const unknown = answerHtml(`Compare ${STRANGER}`, [STRANGER]);
    expect(links(unknown)).toBe(0);
    expect(unknown).toContain(STRANGER);
    expect(links(answerHtml(`About ${ANN}`, undefined))).toBe(0);
    expect(links(answerHtml(`About ${ANN}`, [ANN], { people: new Map() }))).toBe(0);
  });

  test("none inside a longer id, a path or a web address", () => {
    for (const text of [
      `x${ANN}`,
      `${ANN}-2`,
      `/files/${ANN}`,
      `https://example.org/?p=${ANN}`,
      `www.example.org/?p=${ANN}`,
      `/digital-twin?subject=${ANN}`,
      `${ANN}/file.json`,
    ]) {
      expect(splitPeople(text, PEOPLE)).toEqual([{ kind: "text", text }]);
    }
  });

  test("does not say synthetic person twice", () => {
    const html = answerHtml(`For synthetic subject ${ANN}, fine.`, [ANN]);
    expect(html).not.toContain("synthetic subject");
    expect(html).toContain("For <a ");
  });

  test("an incognito chat's link opens a new tab and says so", () => {
    const html = answerHtml(`For ${ANN}`, [ANN], { newTab: true });
    expect(html).toContain('target="_blank"');
    expect(html).toContain("opens in a new tab");
    expect(answerHtml(`For ${ANN}`, [ANN])).not.toContain("_blank");
  });

  test("the reasoning links the same people", () => {
    const html = renderToStaticMarkup(
      createElement(
        PersonLinksValue,
        { value: { people: PEOPLE, newTab: false } },
        createElement(PersonText, { text: `Read ${ANN} and ${BEN}.`, refs: [ANN] }),
      ),
    );
    expect(links(html)).toBe(1);
    expect(html).toContain(BEN);
  });

  test("other inline code stays as written", () => {
    const text = "`subject_ref` and `trend`";
    expect(withoutCodeAroundRefs(text, PEOPLE)).toBe(text);
  });
});

const heartRate = (subject: string | null): ChatView => ({
  id: "view-1",
  kind: "chart.timeseries",
  title: "Heart rate",
  spec: {
    measure: "8867-4",
    label: "Heart rate",
    unit: "/min",
    subject,
    window: { start: "2026-01-01", end: "2026-01-31" },
    points: [{ at: "2026-01-10", value: 62 }],
  },
  sourceAuditIds: ["1"],
});

describe("a view's caption (#1303)", () => {
  const caption = (subject: string | null, people = PEOPLE) =>
    (
      renderToStaticMarkup(
        createElement(
          PersonLinksValue,
          { value: { people, newTab: false } },
          createElement(ViewFigure, { view: heartRate(subject) }),
        ),
      ).match(/<figcaption.*?<\/figcaption>/s)?.[0] ?? ""
    )
      .split(/<[^>]*>/)
      .join("|");

  test("names the person as the answer's link does", () => {
    const link = answerHtml(`For ${BEN}`, [BEN]);
    expect(link).toContain("Synthetic person 2");
    expect(link).toContain("· 29bbf0<");
    expect(caption(BEN)).toContain("Synthetic person 2 · 29bbf0");
    expect(caption(BEN.toUpperCase())).toContain("Synthetic person 2 · 29bbf0");
  });

  test("gives the ref alone for someone outside the list, or before it is read", () => {
    expect(caption(STRANGER)).toContain("subject deadbe|");
    expect(caption(BEN, new Map())).toContain("subject 29bbf0|");
    expect(caption(null)).not.toMatch(/subject|Synthetic/);
  });
});

describe("when the list of people is read", () => {
  const turn = (refs: readonly string[] | undefined): TurnState => ({
    id: "turn-1",
    prompt: "How is this person?",
    answers: [
      {
        id: "answer-1",
        modelId: "qwen3:4b",
        modelName: "Qwen3 4B",
        status: "COMPLETE",
        text: `About ${ANN}.`,
        metrics: null,
        ...(refs === undefined ? {} : { personRefs: refs }),
      },
    ],
  });

  test("once an answer of a synthetic chat names someone its calls read", () => {
    expect(wantsPeople("synthetic", [turn([ANN])])).toBe(true);
    expect(wantsPeople("synthetic", [turn([])])).toBe(false);
    expect(wantsPeople("synthetic", [turn(undefined)])).toBe(false);
    expect(wantsPeople("synthetic", [])).toBe(false);
  });

  test("once a view is about someone, though the text names no one", () => {
    const drawn = (view: ChatView): TurnState => {
      const asked = turn([]);
      return { ...asked, answers: asked.answers.map((a) => ({ ...a, views: [view] })) };
    };
    expect(wantsPeople("synthetic", [drawn(heartRate(ANN))])).toBe(true);
    expect(wantsPeople("synthetic", [drawn(heartRate(null))])).toBe(false);
    expect(wantsPeople("personal", [drawn(heartRate(ANN))])).toBe(false);
  });

  test("never in personal mode, whatever its answers name", () => {
    expect(wantsPeople("personal", [turn([ANN])])).toBe(false);
  });
});

test("the numbers are the Dashboard list's own", async () => {
  const deps = {
    resolveActorId: async () => "actor",
    listSubjects: async () => [
      { ref: ANN, sex: "female" },
      { ref: BEN, sex: null },
    ],
    appendAudit: async () => undefined,
  } as unknown as CohortDeps;
  const list = await loadCohortPeople(() => createCohortListHandler(deps)());
  const people = peopleByRef(list ?? []);
  expect(answerHtml(`About ${BEN}`, [BEN], { people })).toContain("Synthetic person 2");
});

describe("a saved answer", () => {
  const row = (over: Partial<StoredAnswerRow> = {}): StoredAnswerRow => ({
    id: "row-1",
    modelId: "qwen3:4b",
    modelName: "Qwen3 4B",
    status: "COMPLETE",
    text: `About ${ANN}.`,
    reasoningText: `Read ${BEN}.`,
    attribution: null,
    responseDocument: null,
    toolParts: [ANN, BEN].map((ref, index) => ({
      seq: index + 1,
      tool: "trend",
      input: { subject_ref: ref },
      output: { slope: 0.1 },
      argsSha256: "a",
      resultSha256: "b",
      rowCount: 1,
      at: "2026-12-25T00:00:00.000Z",
    })),
    timeToFirstTokenMs: null,
    tokensPerSecond: null,
    inputTokens: null,
    outputTokens: null,
    totalTokens: null,
    costUsd: 0,
    completedAt: null,
    ...over,
  });

  test("keeps the people its answer and reasoning name, so a reload links them too", () => {
    expect(savedAnswer(row()).personRefs).toEqual([ANN, BEN]);
    expect(savedAnswer(row({ status: "STOPPED" })).personRefs).toEqual([]);
  });
});
