import { describe, expect, test } from "bun:test";

import {
  UNCHECKED_ANSWERS_COOKIE,
  UNCHECKED_NOTE,
  uncheckedAnswersCookie,
  uncheckedAnswersFromCookie,
} from "./unchecked-answers";

describe("answers without a source", () => {
  test("only the exact value show shows them; anything else withholds", () => {
    expect(uncheckedAnswersFromCookie("show")).toBe("show");
    expect(uncheckedAnswersFromCookie("withhold")).toBe("withhold");
    expect(uncheckedAnswersFromCookie(undefined)).toBe("withhold");
    expect(uncheckedAnswersFromCookie("SHOW")).toBe("withhold");
  });

  test("the cookie names the choice for the whole site", () => {
    expect(uncheckedAnswersCookie("show")).toStartWith(
      `${UNCHECKED_ANSWERS_COOKIE}=show;`,
    );
    expect(uncheckedAnswersCookie("withhold")).toContain("Path=/");
  });

  test("the note says nothing was checked", () => {
    expect(UNCHECKED_NOTE).toBe(
      "Not checked against your records. TwinLLM found no data or source behind this answer, so its numbers may be invented.",
    );
  });
});
