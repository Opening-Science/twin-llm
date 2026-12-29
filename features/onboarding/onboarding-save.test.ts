import { describe, expect, test } from "bun:test";

import type { AppendInput } from "@/packages/audit/append";

import {
  mergeSwitches,
  saveFlowAnswers,
  type SentAnswers,
  type SwitchChoices,
} from "./onboarding-save";
import { EMPTY_ANSWERS, type OnboardingAnswers } from "./onboarding-steps";

const OPT_INS_OFF = EMPTY_ANSWERS.disabledSources;
const DEFAULTS: SwitchChoices = {
  disabledSources: OPT_INS_OFF,
  liveSources: [],
  twinNotesOff: false,
};

const SENT: SentAnswers = {
  roles: [],
  dataChoice: "demo",
  interest: "",
  disabledSources: OPT_INS_OFF,
  liveSources: [],
  twinNotesOff: false,
};

/** Runs one save against stored switches; says what was audited and stored, in order. */
const save = async (
  stored: SwitchChoices,
  input: Omit<Parameters<typeof saveFlowAnswers>[1], "actor" | "localOnly"> &
    Readonly<{ localOnly?: boolean }>,
  audit: (event: AppendInput) => Promise<unknown> = () => Promise.resolve(),
) => {
  const order: string[] = [];
  const audited: unknown[] = [];
  const saved: OnboardingAnswers[] = [];
  const result = await saveFlowAnswers(
    {
      loadSwitches: () => Promise.resolve(stored),
      audit: async (event) => {
        await audit(event);
        order.push("audit");
        audited.push(event.args);
      },
      store: (answers) => {
        order.push("store");
        saved.push(answers);
        return Promise.resolve();
      },
      logError: () => undefined,
    },
    { actor: "local", localOnly: false, ...input },
  );
  return { result, order, audited, saved: saved.at(0) };
};

describe("saving the first-run flow", () => {
  test("a changed twin notes choice writes one audit row, before the store", async () => {
    const { result, order, audited, saved } = await save(DEFAULTS, {
      answers: { ...SENT, twinNotesOff: true },
      loaded: DEFAULTS,
    });
    expect(result.ok).toBe(true);
    expect(audited).toEqual([{ setting: "twin-notes-loading", value: false }]);
    expect(order).toEqual(["audit", "store"]);
    expect(saved?.twinNotesOff).toBe(true);
  });

  test("nothing changed writes no audit row and still stores the answers", async () => {
    const { audited, order } = await save(DEFAULTS, { answers: SENT, loaded: DEFAULTS });
    expect(audited).toEqual([]);
    expect(order).toEqual(["store"]);
  });

  test("a page that leaves the twin notes choice out keeps the stored one", async () => {
    const { twinNotesOff: _left, ...older } = SENT;
    const { audited, saved } = await save(
      { ...DEFAULTS, twinNotesOff: true },
      { answers: older },
    );
    expect(audited).toEqual([]);
    expect(saved?.twinNotesOff).toBe(true);
  });

  test("a page loaded before saves carried what it knew is taken as sent", async () => {
    const { audited, saved } = await save(
      { ...DEFAULTS, liveSources: ["pubmed"] },
      { answers: SENT },
    );
    expect(audited).toEqual([{ setting: "live-sources", value: [] }]);
    expect(saved?.liveSources).toEqual([]);
  });

  test("an old tab does not undo what was changed on Settings since", async () => {
    // Loaded with every default; since then Settings turned twin notes and the
    // guidelines off and PubMed on. The tab only moves one step on.
    const stored: SwitchChoices = {
      disabledSources: ["guidelines", ...OPT_INS_OFF],
      liveSources: ["pubmed"],
      twinNotesOff: true,
    };
    const { audited, saved } = await save(stored, { answers: SENT, loaded: DEFAULTS });
    expect(audited).toEqual([]);
    expect(saved).toMatchObject(stored);
  });

  test("what was changed on the old tab is saved, and only that", async () => {
    const stored: SwitchChoices = { ...DEFAULTS, twinNotesOff: true };
    const { audited, saved } = await save(stored, {
      answers: { ...SENT, liveSources: ["ensembl"] },
      loaded: DEFAULTS,
    });
    expect(audited).toEqual([{ setting: "live-sources", value: ["ensembl"] }]);
    expect(saved).toMatchObject({ liveSources: ["ensembl"], twinNotesOff: true });
  });

  test("local-only mode keeps no live lookup, whatever is stored or sent", async () => {
    const { saved } = await save(
      { ...DEFAULTS, liveSources: ["pubmed"] },
      {
        answers: { ...SENT, liveSources: ["ensembl"] },
        loaded: DEFAULTS,
        localOnly: true,
      },
    );
    expect(saved?.liveSources).toEqual([]);
  });

  test("when the audit row cannot be written, nothing is stored", async () => {
    const { result, order } = await save(
      DEFAULTS,
      { answers: { ...SENT, twinNotesOff: true }, loaded: DEFAULTS },
      () => Promise.reject(new Error("audit down")),
    );
    expect(result.ok).toBe(false);
    expect(order).toEqual([]);
  });
});

describe("merging this page's changes into the stored switches", () => {
  test("turning a source back on here removes it, and leaves the others alone", () => {
    const loaded: SwitchChoices = {
      ...DEFAULTS,
      disabledSources: ["guidelines", ...OPT_INS_OFF],
    };
    const merged = mergeSwitches({
      stored: { ...loaded, disabledSources: ["guidelines", "gbd", ...OPT_INS_OFF] },
      loaded,
      sent: DEFAULTS,
    });
    expect(merged.disabledSources).not.toContain("guidelines");
    expect(merged.disabledSources).toContain("gbd");
  });
});
