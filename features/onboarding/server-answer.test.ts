import { describe, expect, test } from "bun:test";

import { createFlowSaver, switchChoices, type SwitchChoices } from "./onboarding-save";
import { EMPTY_ANSWERS } from "./onboarding-steps";
import { answerOrSentence, NO_ANSWER } from "./server-answer";

const CHOICES = switchChoices(EMPTY_ANSWERS);

describe("a save on Get started", () => {
  test("passes the server's own result on unchanged", async () => {
    const refused = { ok: false as const, error: "Sign in to keep your choices." };
    expect(await answerOrSentence(() => Promise.resolve({ ok: true }))).toEqual({
      ok: true,
    });
    expect(await answerOrSentence(() => Promise.resolve(refused))).toBe(refused);
  });

  test("says so in a sentence when no answer comes, and never throws", async () => {
    const failed = answerOrSentence(() => Promise.reject(new TypeError("fetch failed")));
    expect(await failed).toEqual({ ok: false, error: NO_ANSWER });
  });

  test("a later try still sends what changed since the last save that worked", async () => {
    const save = createFlowSaver(CHOICES);
    const changed: SwitchChoices = { ...CHOICES, twinNotesOff: true };
    const seen: SwitchChoices[] = [];
    const first = await answerOrSentence(() =>
      save(changed, () => Promise.reject(new TypeError("fetch failed"))),
    );
    const second = await answerOrSentence(() =>
      save(changed, (loaded) => {
        seen.push(loaded);
        return Promise.resolve({ ok: true });
      }),
    );
    expect(first).toEqual({ ok: false, error: NO_ANSWER });
    expect(second).toEqual({ ok: true });
    expect(seen).toEqual([CHOICES]);
  });
});
