import { describe, expect, test } from "bun:test";

import {
  canContinue,
  clampStep,
  demoAvailable,
  EMPTY_ANSWERS,
  isLastStep,
  moveStep,
  normaliseAnswers,
  onboardingReducer,
  purposeNote,
  type OnboardingState,
  openingStep,
  stepLabel,
  withAvailableChoice,
} from "./onboarding-steps";

const start: OnboardingState = { step: 0, answers: EMPTY_ANSWERS };

describe("onboarding steps", () => {
  test("Continue on the first step needs a role and a data choice", () => {
    expect(canContinue(start)).toBe(false);
    const withRole = onboardingReducer(start, { type: "toggle-role", role: "student" });
    expect(canContinue(withRole)).toBe(false);
    const ready = onboardingReducer(withRole, {
      type: "set-data-choice",
      choice: "demo",
    });
    expect(canContinue(ready)).toBe(true);
    expect(canContinue({ ...start, step: 1 })).toBe(true);
  });

  test("roles toggle and keep the catalogue order", () => {
    const one = onboardingReducer(start, { type: "toggle-role", role: "student" });
    const two = onboardingReducer(one, { type: "toggle-role", role: "researcher" });
    expect(two.answers.roles).toEqual(["researcher", "student"]);
    const back = onboardingReducer(two, { type: "toggle-role", role: "student" });
    expect(back.answers.roles).toEqual(["researcher"]);
  });

  test("next and back stay inside the five steps", () => {
    const moved = [1, 2, 3, 4, 5, 6].reduce<OnboardingState>(
      (state) => onboardingReducer(state, { type: "next" }),
      start,
    );
    expect(moved.step).toBe(4);
    expect(isLastStep(moved.step)).toBe(true);
    expect(onboardingReducer(start, { type: "back" }).step).toBe(0);
    expect(stepLabel(moved.step)).toBe("Step 5 of 5");
  });

  test("interest is capped and sources are cleaned", () => {
    const long = onboardingReducer(start, {
      type: "set-interest",
      interest: "a".repeat(600),
    });
    expect(long.answers.interest.length).toBe(500);
    const sources = onboardingReducer(start, {
      type: "set-features",
      features: {
        choices: { "suggested-questions": false },
        disabledSources: ["gbd", "gbd", "guidelines"],
        liveSources: [],
        twinNotesOff: true,
      },
    });
    expect(sources.answers.disabledSources).toEqual(["guidelines", "gbd", "gbd-online"]);
    expect(sources.answers.twinNotesOff).toBe(true);
    expect(sources.answers.featureChoices).toEqual(["suggested-questions:off"]);
    expect(sources.answers.roles).toEqual(start.answers.roles);
  });

  test("stored rows are cleaned on read", () => {
    expect(
      normaliseAnswers({
        roles: ["student", "astronaut", "researcher"],
        dataChoice: "real",
        interest: null,
        disabledSources: ["pubmed", "gbd"],
        liveSources: ["uniprot", "ensembl"],
        twinNotesOff: "yes",
        featureChoices: ["suggested-questions:off", "gone:on", "kiosk"],
      }),
    ).toEqual({
      roles: ["researcher", "student"],
      dataChoice: null,
      interest: "",
      disabledSources: ["gbd", "gbd-online"],
      liveSources: ["ensembl"],
      twinNotesOff: false,
      featureChoices: ["suggested-questions:off"],
    });
    expect(normaliseAnswers({ twinNotesOff: true }).twinNotesOff).toBe(true);
    expect(clampStep(9)).toBe(4);
    expect(clampStep(-2)).toBe(0);
    expect(clampStep(1.5)).toBe(0);
  });
});

describe("live public lookups in the first-run flow (#6)", () => {
  test("off by default, and a switch stores the cleaned list", () => {
    expect(normaliseAnswers({}).liveSources).toEqual([]);
    const state = onboardingReducer(
      { step: 2, answers: normaliseAnswers({}) },
      {
        type: "set-features",
        features: {
          choices: {},
          disabledSources: normaliseAnswers({}).disabledSources,
          liveSources: ["ensembl", "pubmed", "ensembl"],
          twinNotesOff: false,
        },
      },
    );
    expect(state).toEqual({
      step: 2,
      answers: { ...normaliseAnswers({}), liveSources: ["pubmed", "ensembl"] },
    });
  });
});

describe("the demo cohort choice (#477)", () => {
  test("is offered only when synthetic people are loaded", () => {
    expect(demoAvailable(30)).toBe(true);
    expect(demoAvailable(0)).toBe(false);
    expect(demoAvailable("personal")).toBe(false);
    expect(demoAvailable("unread")).toBe(false);
  });

  test("without the demo, the only choice left is picked", () => {
    const saved = { ...EMPTY_ANSWERS, dataChoice: "demo" as const };
    expect(withAvailableChoice(saved, false).dataChoice).toBe("own");
    expect(withAvailableChoice(saved, true).dataChoice).toBe("demo");
    const own = { ...EMPTY_ANSWERS, dataChoice: "own" as const };
    expect(withAvailableChoice(own, false).dataChoice).toBe("own");
    // The only choice is picked, so Continue needs just a role.
    expect(withAvailableChoice(EMPTY_ANSWERS, false).dataChoice).toBe("own");
    expect(withAvailableChoice(EMPTY_ANSWERS, true).dataChoice).toBeNull();
  });
});

describe("the purpose step's data-mode sentence", () => {
  const note = "This server runs on synthetic data.";
  test("is left out in the Mac app when there are no demo people", () => {
    expect(purposeNote(note, { demo: false, appMode: true })).toBe("");
  });
  test("stays everywhere else", () => {
    expect(purposeNote(note, { demo: true, appMode: true })).toBe(note);
    expect(purposeNote(note, { demo: false, appMode: false })).toBe(note);
  });
});

describe("a skipped step is passed over", () => {
  test("forward and back step over Connect when it is skipped", () => {
    expect(moveStep(0, 1, ["connect"])).toBe(2);
    expect(moveStep(2, -1, ["connect"])).toBe(0);
    expect(moveStep(0, 1)).toBe(1);
  });

  test("a saved place on a skipped step opens at the next one", () => {
    expect(openingStep(1, ["connect"])).toBe(2);
    expect(openingStep(1)).toBe(1);
  });

  test("the progress counts only the steps shown", () => {
    expect(stepLabel(2, ["connect"])).toBe("Step 2 of 4");
    expect(stepLabel(2)).toBe("Step 3 of 5");
  });
});
