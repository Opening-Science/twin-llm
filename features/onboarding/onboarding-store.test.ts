import { describe, expect, test } from "bun:test";

import {
  EMPTY_ONBOARDING,
  loadChatDisabledSources,
  loadDisabledSources,
  loadOnboardingOrEmpty,
  needsOnboarding,
  type OnboardingUserState,
  type StoredOnboarding,
} from "./onboarding-store";

const needs = (state: OnboardingUserState | null) =>
  needsOnboarding("local", {
    findUserState: async () => state,
    logError: () => undefined,
  });

describe("needsOnboarding", () => {
  test("no profile and no thread: onboarding", async () => {
    expect(await needs({ completed: false, hasThread: false })).toBe(true);
  });

  test("no profile but a thread: an existing user, no onboarding", async () => {
    expect(await needs({ completed: false, hasThread: true })).toBe(false);
  });

  test("completed or skipped: no onboarding", async () => {
    expect(await needs({ completed: true, hasThread: false })).toBe(false);
  });

  test("no user row yet: onboarding", async () => {
    expect(await needs(null)).toBe(true);
  });

  test("a failed read never traps anyone on /start", async () => {
    const logged: string[] = [];
    const result = await needsOnboarding("local", {
      findUserState: async () => {
        throw new TypeError("relation does not exist");
      },
      logError: (message, name) => logged.push(`${message} ${name}`),
    });
    expect(result).toBe(false);
    expect(logged).toEqual(["[onboarding] could not read completion TypeError"]);
  });
});

describe("the sources a person switched off, for a chat turn", () => {
  const stored = (disabledSources: readonly string[]) => async () => ({
    disabledSources,
    optedInSources: [],
  });
  const failing = async () => {
    throw new TypeError("synthetic: connection lost");
  };

  test("a read that works gives the stored choices, as Settings shows them", async () => {
    for (const choices of [[], ["gbd"], ["wearable-analytics", "gbd"]]) {
      const chat = await loadChatDisabledSources("user-1", stored(choices));
      expect(chat).toEqual(await loadDisabledSources("user-1", stored(choices)));
      expect(chat.includes("wearable-analytics")).toBe(
        choices.includes("wearable-analytics"),
      );
    }
  });

  test("a read that fails holds the wearable readings back", async () => {
    expect(await loadChatDisabledSources("user-1", failing)).toContain(
      "wearable-analytics",
    );
    expect(await loadDisabledSources("user-1", failing)).not.toContain(
      "wearable-analytics",
    );
  });
});

describe("loadOnboardingOrEmpty", () => {
  test("a failed read opens a fresh flow and logs the error name only", async () => {
    const logged: string[] = [];
    const result = await loadOnboardingOrEmpty("user-1", {
      load: async () => {
        throw new RangeError('table "onboarding_profiles" does not exist');
      },
      logError: (message, name) => logged.push(`${message} ${name}`),
    });
    expect(result).toEqual({
      answers: {
        roles: [],
        dataChoice: null,
        interest: "",
        disabledSources: [
          "gbd",
          "ark-genome",
          "vcf-variants",
          "imported-data",
          "gbd-online",
        ],
        liveSources: [],
        twinNotesOff: false,
        featureChoices: [],
      },
      step: 0,
      completed: false,
    });
    expect(logged).toEqual(["[onboarding] could not read saved answers RangeError"]);
  });

  test("saved answers come back as stored; no user is a fresh flow", async () => {
    const saved: StoredOnboarding = {
      answers: {
        roles: ["student"],
        dataChoice: "demo",
        interest: "HRV",
        disabledSources: ["gbd"],
        liveSources: [],
        twinNotesOff: true,
        featureChoices: ["suggested-questions:off"],
      },
      step: 3,
      completed: false,
    };
    expect(await loadOnboardingOrEmpty("user-1", { load: async () => saved })).toEqual(
      saved,
    );
    expect(await loadOnboardingOrEmpty(null)).toBe(EMPTY_ONBOARDING);
  });
});
