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
import type { ToolCard, TurnState } from "./conversation";
import { NumberText } from "./number-text";
import { AboutPerson, PersonLinksValue, PersonText, wantsPeople } from "./person-link";
import {
  cardSubject,
  peopleByRef,
  personRefs,
  type PersonRefPart,
  splitPeople,
  unnamedSubject,
  withoutCodeAroundRefs,
  writesRef,
} from "./person-links";
import { toolCardOf } from "./tool-cards";
import { ToolSteps } from "./tool-steps";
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
    window: { start: "2026-01-09", end: "2026-01-11" },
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

  test("a reopened answer whose reasoning alone wrote the ID still leads to the person (#1333)", () => {
    const part = {
      seq: 1,
      tool: "trend",
      input: { subject_ref: ANN },
      output: { slope: 0.1 },
      argsSha256: "a",
      resultSha256: "b",
      rowCount: 1,
      at: "2026-12-25T00:00:00.000Z",
    };
    const answer = savedAnswer(
      row({
        text: "This synthetic research subject has a rising trend.",
        reasoningText: `I read ${ANN} first.`,
        toolParts: [part],
      }),
    );
    // The stored list names them, because the reasoning did; the reply shows no link.
    expect(answer.personRefs).toEqual([ANN]);
    expect(answerHtml(answer.text, answer.personRefs)).not.toContain("Synthetic person");
    expect(unnamedSubject(answer.tools ?? [], answer.text, answer.personRefs)).toBe(ANN);
    const html = renderToStaticMarkup(
      createElement(
        PersonLinksValue,
        { value: { people: PEOPLE, newTab: false } },
        createElement(AboutPerson, {
          tools: answer.tools ?? [],
          text: answer.text,
          refs: answer.personRefs,
        }),
      ),
    );
    expect(html).toContain("About");
    expect(html).toContain(`href="/customize/data/cohort/subjects/${ANN}"`);
    expect(links(html)).toBe(1);
  });
});

const PLAIN = "This synthetic research subject has 528 readings.";

/** A step's card as the stream and a saved answer both build it. */
const card = (id: string, input: unknown, output: unknown): ToolCard => {
  const built = toolCardOf({
    type: "tool-subject_window",
    toolCallId: id,
    state: "output-available",
    input,
    output,
  });
  if (built === null) throw new Error("no card");
  return built;
};

const windowOf = (ref: string, id = "call-1"): ToolCard =>
  card(id, { subject_ref: ref }, { rows: Array.from({ length: 528 }, () => ({})) });

describe("an answer that never writes the person's ref (#1333)", () => {
  test("is about the one person its calls asked about", () => {
    expect(cardSubject(windowOf(ANN))).toBe(ANN);
    expect(unnamedSubject([windowOf(ANN)], PLAIN, [])).toBe(ANN);
    expect(unnamedSubject([windowOf(ANN)], PLAIN, undefined)).toBe(ANN);
    expect(
      unnamedSubject([windowOf(ANN), windowOf(ANN.toUpperCase(), "call-2")], PLAIN, []),
    ).toBe(ANN);
    const listing = card("call-0", {}, { subjects: [{ subject_ref: BEN }] });
    expect(unnamedSubject([listing, windowOf(ANN)], PLAIN, [])).toBe(ANN);
  });

  test("not when the text links them already, or the calls asked about two people", () => {
    expect(unnamedSubject([windowOf(ANN)], `About ${ANN}.`, [ANN])).toBeNull();
    expect(
      unnamedSubject([windowOf(ANN)], `About \`${ANN}\`.`, [ANN.toUpperCase()]),
    ).toBeNull();
    expect(
      unnamedSubject([windowOf(ANN), windowOf(BEN, "call-2")], PLAIN, []),
    ).toBeNull();
    expect(unnamedSubject([], PLAIN, [])).toBeNull();
  });

  test("is decided from the reply shown: a ref only the reasoning wrote hides nothing", () => {
    // A saved answer's list also holds what its reasoning named; the reply has no link then.
    expect(unnamedSubject([windowOf(ANN)], PLAIN, [ANN])).toBe(ANN);
    // Written only inside an address, the ref is not drawn as a link either.
    expect(writesRef(`See /subjects/${ANN} for more.`, ANN)).toBe(false);
    expect(unnamedSubject([windowOf(ANN)], `See /subjects/${ANN}.`, [ANN])).toBe(ANN);
    // And a ref the text writes but no call read is not linked, so the line stays.
    expect(unnamedSubject([windowOf(ANN)], `About ${ANN}.`, [])).toBe(ANN);
  });

  test("counts a ref exactly where the answer draws the link, never in code or a link's label", () => {
    const personHref = `href="/customize/data/cohort/subjects/${ANN}"`;
    const cases: readonly (readonly [string, boolean])[] = [
      [`About ${ANN}.`, true],
      [`About \`${ANN}\`.`, true],
      [`About **${ANN}**.`, true],
      [`- first\n- about ${ANN}`, true],
      [`| Who |\n| --- |\n| ${ANN} |`, true],
      [`> About ${ANN}.`, true],
      [`Called with \`subject_ref=${ANN}\`.`, false],
      [`Called with \`{"subject_ref": "${ANN}"}\` and no more.`, false],
      [`See [${ANN}](https://example.org/page).`, false],
      [`See [the record of ${ANN}](https://example.org/page).`, false],
      [`See /subjects/${ANN} for more.`, false],
      [PLAIN, false],
    ];
    for (const [text, linked] of cases) {
      // The check and the drawn answer must agree, whatever the text.
      expect([text, answerHtml(text, [ANN]).includes(personHref)]).toEqual([
        text,
        linked,
      ]);
      expect([text, writesRef(text, ANN)]).toEqual([text, linked]);
      expect([text, unnamedSubject([windowOf(ANN)], text, [ANN])]).toEqual([
        text,
        linked ? null : ANN,
      ]);
    }
    // Code beside a plain mention: the plain one is the link.
    expect(writesRef(`\`subject_ref=${ANN}\` is ${ANN}.`, ANN)).toBe(true);
  });

  test("not from a call that was refused, found nothing, failed or still runs", () => {
    const input = { subject_ref: ANN };
    const refused = card("call-1", input, { code: "SUBJECT_SCOPE_VIOLATION" });
    const nothing = card("call-1", input, { code: "NO_ROWS" });
    const failed = toolCardOf({
      type: "tool-subject_window",
      toolCallId: "call-1",
      state: "output-error",
      input,
    });
    const running = toolCardOf({
      type: "tool-subject_window",
      toolCallId: "call-1",
      state: "input-available",
      input,
    });
    for (const each of [refused, nothing, failed, running]) {
      if (each === null) throw new Error("no card");
      expect(cardSubject(each)).toBeNull();
      expect(unnamedSubject([each], PLAIN, [])).toBeNull();
    }
  });

  const about = (
    tools: readonly ToolCard[],
    refs: readonly string[],
    people = PEOPLE,
    text = PLAIN,
  ) =>
    renderToStaticMarkup(
      createElement(
        PersonLinksValue,
        { value: { people, newTab: false } },
        createElement(AboutPerson, { tools, text, refs }),
      ),
    );

  test("shows that person once, as the link the text would have had", () => {
    const html = about([windowOf(ANN)], []);
    expect(html).toContain("About");
    expect(html).toContain("Synthetic person 1");
    expect(html).toContain("· 080b06<");
    expect(html).toContain(`href="/customize/data/cohort/subjects/${ANN}"`);
    expect(links(html)).toBe(1);
  });

  test("shows nothing for someone outside the list, in personal mode, or twice", () => {
    expect(about([windowOf(STRANGER)], [])).toBe("");
    expect(about([windowOf(ANN)], [], new Map())).toBe("");
    expect(about([windowOf(ANN)], [ANN], PEOPLE, `About ${ANN}.`)).toBe("");
  });

  test("the list is read once a call asked about someone", () => {
    const turn: TurnState = {
      id: "turn-1",
      prompt: "How is this person?",
      answers: [
        {
          id: "answer-1",
          modelId: "qwen3:4b",
          modelName: "Qwen3 4B",
          status: "COMPLETE",
          text: "This synthetic research subject has 528 readings.",
          metrics: null,
          personRefs: [],
          tools: [windowOf(ANN)],
        },
      ],
    };
    expect(wantsPeople("synthetic", [turn])).toBe(true);
    expect(wantsPeople("personal", [turn])).toBe(false);
  });
});

describe("a step's card about a person (#1333)", () => {
  const steps = (tools: readonly ToolCard[], people = PEOPLE) =>
    renderToStaticMarkup(
      createElement(
        PersonLinksValue,
        { value: { people, newTab: false } },
        createElement(ToolSteps, {
          prefix: "p",
          tools,
          state: "done",
          workingLabel: "Working",
          numberCheck: null,
          numbersByCall: new Map(),
          reveal: null,
        }),
      ),
    );

  test("names the person and opens their page from the subject and the row count", () => {
    const html = steps([windowOf(ANN)]);
    const href = `href="/customize/data/cohort/subjects/${ANN}"`;
    expect(html.split(href)).toHaveLength(3);
    expect(html).toContain("Synthetic person 1");
    expect(html).toMatch(/<a [^>]*>528 rows<\/a>/);
    // The header is one button, so its own row count stays text.
    expect(html).not.toMatch(/<button[^>]*>(?:(?!<\/button>).)*<a /s);
  });

  test("keeps the ref as text for someone the list does not know, and in personal mode", () => {
    for (const html of [steps([windowOf(STRANGER)]), steps([windowOf(ANN)], new Map())]) {
      expect(links(html)).toBe(0);
      expect(html).toContain("528 rows");
    }
    expect(steps([windowOf(STRANGER)])).toContain(STRANGER);
  });

  test("a refused call links nobody", () => {
    const refused = card(
      "call-1",
      { subject_ref: ANN },
      { code: "SUBJECT_SCOPE_VIOLATION" },
    );
    const html = steps([refused]);
    expect(links(html)).toBe(0);
    expect(html).toContain(ANN);
  });
});
