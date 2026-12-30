import { describe, expect, test } from "bun:test";

import { syntheticPersonMap } from "@/packages/health-map/synthetic-person";

import {
  addedWords,
  DAILY_QUESTIONS,
  parseQuestion,
  questionSteps,
} from "./daily-questions";
import { shortAmount, sizeDetail } from "./map-screen-model";

const map = syntheticPersonMap();

describe("the answer-first questions", () => {
  test("five everyday Daily life questions, each with its steps on the map", () => {
    expect(DAILY_QUESTIONS.length).toBe(5);
    for (const question of DAILY_QUESTIONS) {
      const steps = questionSteps(map, question);
      expect([question.id, steps.length]).toEqual([question.id, question.linkIds.length]);
      for (const step of steps) {
        expect(step.from.views).toContain("daily");
        expect(step.to.views).toContain("daily");
        expect(step.why.length).toBeGreaterThan(0);
        expect(step.sure.length).toBeGreaterThan(0);
      }
    }
  });

  test("an answer that leans on a suggestion says it is not known yet", () => {
    for (const question of DAILY_QUESTIONS) {
      const suggested = questionSteps(map, question).some((step) => !step.link.accepted);
      if (suggested) {
        expect(question.answer).toStartWith("Not known yet.");
        expect(question.answer).toContain("not accepted");
      }
    }
  });

  test("no answer says one thing causes another", () => {
    for (const { answer } of DAILY_QUESTIONS) {
      expect(answer).not.toMatch(/\b(causes|caused by|because of|leads to)\b/i);
    }
  });

  test("every number in an answer stands on one of its links", () => {
    for (const question of DAILY_QUESTIONS) {
      const said = questionSteps(map, question)
        .map(({ link }) => `${link.text} ${link.size ?? ""} ${link.confidence.reason}`)
        .join(" ");
      for (const number of question.answer.match(/\d[\d,.]*\d|\d/g) ?? []) {
        expect([question.id, number, said.includes(number)]).toEqual([
          question.id,
          number,
          true,
        ]);
      }
    }
  });

  test("the drawing's amount and the step's words together keep the whole size", () => {
    for (const question of DAILY_QUESTIONS) {
      for (const { link } of questionSteps(map, question)) {
        expect(shortAmount(link)).not.toBeNull();
        expect(link.size).toEndWith(`(${sizeDetail(link) ?? "missing"})`);
      }
    }
  });

  test("a suggested step says so", () => {
    const glucose = parseQuestion("sleep-glucose");
    expect(questionSteps(map, glucose)[0]?.kindWords).toStartWith(
      "Suggested, not accepted",
    );
  });

  test("an unknown question falls back to the first", () => {
    expect(parseQuestion("nope").id).toBe("short-sleep");
  });

  test("each step says how much and what to look at next", () => {
    for (const question of DAILY_QUESTIONS) {
      for (const step of questionSteps(map, question)) {
        expect([step.link.id, step.size.startsWith("How much: ")]).toEqual([
          step.link.id,
          true,
        ]);
        expect(step.size).not.toContain("not in the data");
        expect(step.next).not.toBeNull();
      }
    }
  });

  test("exam week is a dot the person added, not a filing link", () => {
    const exam = map.dots.find((dot) => dot.id === "exam-week");
    expect(exam === undefined ? null : addedWords(exam)).toStartWith("Added by you, ");
    expect(
      map.links.some((link) => link.from === "exam-week" && link.kind === "person"),
    ).toBe(false);
  });
});
