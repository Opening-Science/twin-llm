import { describe, expect, test } from "bun:test";

import type { TurnSkill } from "@/infrastructure/skill-gate";

import { runnableSkills } from "./load-skills";
import { skillsFor, skillsSwitchedOff } from "./user-skill-store";

const OWN: TurnSkill = {
  name: "my-week",
  description: "A synthetic person's own skill.",
  tools: ["coverage"],
  sources: ["cohort-records"],
  providers: ["ollama"],
  views: [],
  instructions: "Describe the week.",
};

const ports = (off: boolean) => {
  const reads: string[] = [];
  return {
    reads,
    switchedOff: async () => off,
    own: async (userId: string) => {
      reads.push(userId);
      return [OWN];
    },
  };
};

describe("skillsSwitchedOff", () => {
  const LIMITS = { localOnly: false, appMode: false };
  const stored = (featureChoices: string[]) => ({
    findRow: async () => ({ featureChoices }),
    limits: () => LIMITS,
  });

  test("follows the person's choice, and the default when they made none", async () => {
    expect(await skillsSwitchedOff("u1", stored(["skills:off"]))).toBe(true);
    expect(await skillsSwitchedOff("u1", stored(["skills:on"]))).toBe(false);
    expect(await skillsSwitchedOff("u1", stored([]))).toBe(false);
    expect(await skillsSwitchedOff(null, stored(["skills:off"]))).toBe(false);
  });

  test("a switch that cannot be read counts as off", async () => {
    const errors: string[] = [];
    const off = await skillsSwitchedOff("u1", {
      findRow: async () => {
        throw new TypeError("connection to 10.0.0.7 refused");
      },
      limits: () => LIMITS,
      logError: (message, name) => errors.push(`${message} ${name}`),
    });
    expect(off).toBe(true);
    expect(errors).toEqual(["[features] could not read feature choices TypeError"]);
  });
});

describe("the Skills switch and the / list", () => {
  test("on, it lists the ready-made skills and then the person's own", async () => {
    const given = ports(false);
    const names = (await skillsFor("u1", given)).map((skill) => skill.name);
    expect(names).toEqual([...runnableSkills().map((skill) => skill.name), "my-week"]);
    expect(given.reads).toEqual(["u1"]);
  });

  test("off, it lists none and does not read the person's own", async () => {
    const given = ports(true);
    expect(await skillsFor("u1", given)).toEqual([]);
    expect(given.reads).toEqual([]);
  });
});
