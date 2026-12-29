import { describe, expect, test } from "bun:test";

import {
  bindToSubject,
  chipSend,
  leadSubject,
  MAX_CHIPS,
  parseSuggestions,
} from "./suggestion-send";

const CHIP = {
  label: "How has their heart rate changed?",
  prompt:
    "For synthetic subject 29bbf012-0000-4000-8000-000000000001, using LOINC 8867-4, how has their heart rate changed?",
};

describe("a suggested question sent (SPEC 7.6)", () => {
  test("unchanged: the grounded prompt goes, the bubble shows the short text", () => {
    expect(chipSend(CHIP.label, CHIP)).toEqual({
      prompt: CHIP.prompt,
      label: CHIP.label,
    });
  });

  test("with text added after it: the grounded prompt plus the added text", () => {
    const typed = `${CHIP.label} Since January?`;
    expect(chipSend(typed, CHIP)).toEqual({
      prompt: `${CHIP.prompt} Since January?`,
      label: typed,
    });
  });

  test("any other edit sends what was typed", () => {
    expect(chipSend("How has their weight changed?", CHIP)).toEqual({
      prompt: "How has their weight changed?",
      label: null,
    });
    expect(chipSend("  plain question ", null)).toEqual({
      prompt: "plain question",
      label: null,
    });
  });
});

describe("the server's chips", () => {
  test("at most five, each with a label and a prompt", () => {
    const questions = Array.from({ length: 7 }, (_, index) => ({
      label: `Question ${String(index)}`,
      prompt: `Prompt ${String(index)}`,
    }));
    const parsed = parseSuggestions({
      heading: "Suggested for Synthetic person 1",
      questions: [...questions, { label: "", prompt: "x" }],
    });
    expect(parsed?.questions.length).toBe(MAX_CHIPS);
    expect(parsed?.heading).toBe("Suggested for Synthetic person 1");
  });

  test("anything else reads as no chips", () => {
    expect(parseSuggestions(null)).toBeNull();
    expect(parseSuggestions({ heading: 1, questions: [] })).toBeNull();
    expect(parseSuggestions({ heading: "", questions: [] })).toEqual({
      heading: "",
      questions: [],
    });
  });
});

const PERSON = "080b069b-5108-46b6-ecef-6aacd3b9ef3f";

describe("a typed question is about the person on screen", () => {
  test("a typed question with no subject gets the chip's lead; the bubble shows what was typed", () => {
    expect(bindToSubject(chipSend("What is their latest HbA1c?", null), PERSON)).toEqual({
      prompt: `For synthetic subject ${PERSON}, what is their latest HbA1c?`,
      label: "What is their latest HbA1c?",
    });
  });

  test("a follow-up keeps its own words as the bubble", () => {
    expect(bindToSubject({ prompt: "And their glucose?", label: null }, PERSON)).toEqual({
      prompt: `For synthetic subject ${PERSON}, and their glucose?`,
      label: "And their glucose?",
    });
  });

  test("a chip's grounded prompt is sent unchanged", () => {
    const sent = chipSend(CHIP.label, CHIP);
    expect(bindToSubject(sent, PERSON)).toEqual(sent);
  });

  test("a prompt that names a subject itself is sent unchanged", () => {
    const own = { prompt: `How old is ${PERSON.toUpperCase()}?`, label: null };
    expect(bindToSubject(own, PERSON)).toEqual(own);
  });

  test("no subject on screen: sent unchanged", () => {
    const plain = { prompt: "What does HbA1c measure?", label: null };
    expect(bindToSubject(plain, null)).toEqual(plain);
  });

  test("a question that starts with an acronym keeps its case", () => {
    expect(bindToSubject({ prompt: "LDL cholesterol?", label: null }, PERSON)).toEqual({
      prompt: `For synthetic subject ${PERSON}, LDL cholesterol?`,
      label: "LDL cholesterol?",
    });
    expect(bindToSubject({ prompt: "A", label: null }, PERSON).prompt).toBe(
      `For synthetic subject ${PERSON}, a`,
    );
  });

  test("the word I keeps its capital; a word that starts with I does not", () => {
    const lead = (prompt: string) =>
      bindToSubject({ prompt, label: null }, PERSON).prompt;
    expect(lead("I think my glucose rose?")).toBe(
      `For synthetic subject ${PERSON}, I think my glucose rose?`,
    );
    expect(lead("I've had a fever, is it in my record?")).toBe(
      `For synthetic subject ${PERSON}, I've had a fever, is it in my record?`,
    );
    expect(lead("I’m asking about HbA1c")).toBe(
      `For synthetic subject ${PERSON}, I’m asking about HbA1c`,
    );
    expect(lead("Is their glucose high?")).toBe(
      `For synthetic subject ${PERSON}, is their glucose high?`,
    );
  });

  test("the thread's subject comes first, then the chips'", () => {
    const other = "11111111-2222-4333-8444-555555555555";
    expect(leadSubject(true, PERSON, other)).toBe(PERSON);
    expect(leadSubject(true, undefined, other)).toBe(other);
    expect(leadSubject(true, undefined, null)).toBeNull();
  });

  test("with no chips, the person the page was opened for is still meant", () => {
    const other = "00000000-0000-4000-8000-000000000002";
    expect(leadSubject(true, undefined, null, PERSON)).toBe(PERSON);
    expect(leadSubject(true, undefined, other, PERSON)).toBe(other);
    expect(leadSubject(true, other, null, PERSON)).toBe(other);
    expect(leadSubject(false, undefined, null, PERSON)).toBeNull();
  });

  test("a personal chat never binds a typed question, whatever the chips named", () => {
    expect(leadSubject(false, PERSON, PERSON)).toBeNull();
    const typed = chipSend("What is their latest HbA1c?", null);
    expect(bindToSubject(typed, leadSubject(false, undefined, PERSON))).toEqual(typed);
  });
});

describe("the subject the chips are about", () => {
  test("a valid subject ref is kept, lower case", () => {
    const parsed = parseSuggestions({
      heading: "Suggested for Synthetic person 1",
      questions: [CHIP],
      subject: { ref: PERSON.toUpperCase(), label: "Synthetic person 1" },
    });
    expect(parsed?.subjectRef).toBe(PERSON);
  });

  test("anything that is not a subject ref is dropped", () => {
    for (const subject of [{ ref: "subject_ref" }, { ref: 42 }, "x", null, {}]) {
      const parsed = parseSuggestions({ heading: "h", questions: [CHIP], subject });
      expect(parsed?.subjectRef).toBeUndefined();
    }
  });
});
