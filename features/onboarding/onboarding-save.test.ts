import { describe, expect, test } from "bun:test";

import type { AppendInput } from "@/packages/audit/append";

import {
  createFlowSaver,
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
  featureChoices: [],
};

const SENT: SentAnswers = {
  roles: [],
  dataChoice: "demo",
  interest: "",
  disabledSources: OPT_INS_OFF,
  liveSources: [],
  twinNotesOff: false,
  featureChoices: [],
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

  test("a changed switch of the new list writes one audit row and is stored", async () => {
    const { audited, order, saved } = await save(DEFAULTS, {
      answers: { ...SENT, featureChoices: ["suggested-questions:off"] },
      loaded: DEFAULTS,
    });
    expect(audited).toEqual([
      { setting: "feature-switches", value: ["suggested-questions:off"] },
    ]);
    expect(order).toEqual(["audit", "store"]);
    expect(saved?.featureChoices).toEqual(["suggested-questions:off"]);
  });

  test("a page that leaves the new list out keeps what is stored", async () => {
    const stored = { ...DEFAULTS, featureChoices: ["suggested-questions:off"] };
    const { featureChoices: _sent, ...older } = SENT;
    const { featureChoices: _known, ...knew } = DEFAULTS;
    for (const loaded of [undefined, knew]) {
      const { audited, saved } = await save(stored, {
        answers: older,
        ...(loaded === undefined ? {} : { loaded }),
      });
      expect(audited).toEqual([]);
      expect(saved?.featureChoices).toEqual(["suggested-questions:off"]);
    }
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
      featureChoices: ["suggested-questions:off"],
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

describe("saves in a row from one page", () => {
  /** A server that merges as the action does and answers only when told to. */
  const slowServer = () => {
    let stored = DEFAULTS;
    const waiting: (() => void)[] = [];
    const send =
      (sent: SwitchChoices, ok = true) =>
      (loaded: SwitchChoices) =>
        new Promise<{ ok: boolean }>((resolve) => {
          waiting.push(() => {
            if (ok) stored = mergeSwitches({ stored, loaded, sent });
            resolve({ ok });
          });
        });
    const answerNext = async () => {
      await Bun.sleep(0);
      waiting.shift()?.();
      await Bun.sleep(0);
    };
    return { send, answerNext, stored: () => stored, waiting: () => waiting.length };
  };
  const PUBMED_ON: SwitchChoices = { ...DEFAULTS, liveSources: ["pubmed"] };

  test("on, then off before the first save answers, ends with off stored", async () => {
    const server = slowServer();
    const save = createFlowSaver(DEFAULTS);
    const first = save(PUBMED_ON, server.send(PUBMED_ON));
    const second = save(DEFAULTS, server.send(DEFAULTS));
    await Bun.sleep(0);
    expect(server.waiting()).toBe(1);
    await server.answerNext();
    expect(server.stored().liveSources).toEqual(["pubmed"]);
    await server.answerNext();
    await Promise.all([first, second]);
    expect(server.stored().liveSources).toEqual([]);
  });

  test("a failed save is not taken as known, so the next one sends the change", async () => {
    const server = slowServer();
    const save = createFlowSaver(DEFAULTS);
    const first = save(PUBMED_ON, server.send(PUBMED_ON, false));
    const second = save(PUBMED_ON, server.send(PUBMED_ON));
    await server.answerNext();
    await server.answerNext();
    expect((await first).ok).toBe(false);
    expect((await second).ok).toBe(true);
    expect(server.stored().liveSources).toEqual(["pubmed"]);
  });

  test("a save that throws does not hold up the ones after it", async () => {
    const save = createFlowSaver(DEFAULTS);
    const first = save(PUBMED_ON, () => Promise.reject(new Error("offline")));
    const second = save(DEFAULTS, () => Promise.resolve({ ok: true }));
    expect(first).rejects.toThrow("offline");
    expect((await second).ok).toBe(true);
  });
});

describe("merging this page's changes into the stored switches", () => {
  const OFF = ["suggested-questions:off"];
  const ON = ["suggested-questions:on"];
  const merged = (
    stored: readonly string[],
    loaded: readonly string[],
    sent: readonly string[],
  ) =>
    mergeSwitches({
      stored: { ...DEFAULTS, featureChoices: stored },
      loaded: { ...DEFAULTS, featureChoices: loaded },
      sent: { ...DEFAULTS, featureChoices: sent },
    }).featureChoices;

  test("a switch of the new list: this page's change wins, and only its change", () => {
    expect(merged(OFF, OFF, ON)).toEqual(ON);
    expect(merged(ON, [], OFF)).toEqual(OFF);
    // Changed on Settings since this page loaded, untouched here.
    expect(merged(OFF, ON, ON)).toEqual(OFF);
    expect(merged(["kiosk:off"], [], OFF)).toEqual([...OFF, "kiosk:off"]);
  });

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
