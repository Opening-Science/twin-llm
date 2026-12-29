import "server-only";

import { database } from "@/infrastructure/database";
import {
  featureAllowedOnceRead,
  type FeatureStorePorts,
} from "@/infrastructure/feature-switch-store";
import type { TurnSkill } from "@/infrastructure/skill-gate";

import { findRunnableSkill, runnableSkills } from "./load-skills";
import { type UserSkillInput, type UserSkillRow, userTurnSkill } from "./user-skill";

/**
 * Where a person's own skills (#174) are kept. Every read and write filters
 * on the owner; nobody else can list, run, change or delete them.
 */

const FIELDS = {
  id: true,
  name: true,
  description: true,
  instructions: true,
  tools: true,
  sources: true,
  providers: true,
  views: true,
} as const;

export const listUserSkills = async (userId: string): Promise<readonly UserSkillRow[]> =>
  database().userSkill.findMany({
    where: { userId },
    select: FIELDS,
    orderBy: { name: "asc" },
    take: 100,
  });

export const getUserSkill = async (
  userId: string,
  id: string,
): Promise<UserSkillRow | null> =>
  database().userSkill.findFirst({ where: { id, userId }, select: FIELDS });

/** The person's skills that pass today's rules, as the chat runs them. */
export const userTurnSkills = async (userId: string): Promise<readonly TurnSkill[]> =>
  (await listUserSkills(userId)).flatMap((row) => {
    const skill = userTurnSkill(row);
    return skill === null ? [] : [skill];
  });

/** A shipped skill by name, else the person's own; null when neither runs. */
export const findSkillFor = async (
  name: string,
  userId: string | null,
): Promise<TurnSkill | null> => {
  const shipped = findRunnableSkill(name);
  if (shipped !== null || userId === null) return shipped;
  const row = await database().userSkill.findUnique({
    where: { userId_name: { userId, name } },
    select: FIELDS,
  });
  return row === null ? null : userTurnSkill(row);
};

/**
 * Whether this person switched skills off (the "Skills" feature switch,
 * #1262). It covers the skills a person runs by name, shipped or their own.
 * A specialist's built-in skill is part of the specialist and is not asked.
 * A switch that cannot be read counts as off: a person's own skill is text
 * they wrote, it goes to the model, and a scheduled run has nobody watching.
 */
export const skillsSwitchedOff = async (
  userId: string | null,
  ports: Partial<FeatureStorePorts> = {},
): Promise<boolean> => !(await featureAllowedOnceRead(userId, "skills", ports));

/**
 * The person's own skills for the palette, or none when they cannot be read
 * (a database without the table, or a client generated before it). Every
 * shell page renders the palette, so a failure here must not take the page
 * down with it; the chat still refuses an own skill it cannot load.
 */
const ownSkillsForPalette = async (userId: string): Promise<readonly TurnSkill[]> => {
  try {
    return await userTurnSkills(userId);
  } catch (error) {
    console.error(
      "[skills] own skills unreadable",
      error instanceof Error ? error.name : "unknown",
    );
    return [];
  }
};

/**
 * Shipped skills, then the person's own (marked `own`), as the palette and
 * search list them. None while the person has skills switched off, and then
 * their own skills are not read either.
 */
export const skillsFor = async (
  userId: string | null,
  ports: Readonly<{
    switchedOff: (userId: string | null) => Promise<boolean>;
    own: (userId: string) => Promise<readonly TurnSkill[]>;
  }> = { switchedOff: skillsSwitchedOff, own: ownSkillsForPalette },
): Promise<readonly (TurnSkill & Readonly<{ own?: true }>)[]> => {
  if (await ports.switchedOff(userId)) return [];
  return [
    ...runnableSkills(),
    ...(userId === null ? [] : await ports.own(userId)).map((skill) => ({
      ...skill,
      own: true as const,
    })),
  ];
};

const data = (skill: UserSkillInput) => ({
  name: skill.frontmatter.name,
  description: skill.frontmatter.description,
  instructions: skill.instructions,
  tools: [...skill.frontmatter.tools],
  sources: [...skill.frontmatter.sources],
  providers: [...skill.frontmatter.providers],
  views: [...skill.frontmatter.views],
});

export const countUserSkills = async (userId: string): Promise<number> =>
  database().userSkill.count({ where: { userId } });

export const createUserSkill = async (userId: string, skill: UserSkillInput) =>
  database().userSkill.create({ data: { userId, ...data(skill) }, select: { id: true } });

/** Updates only the owner's row; returns false when there is none. */
export const updateUserSkill = async (
  userId: string,
  id: string,
  skill: UserSkillInput,
): Promise<boolean> =>
  (await database().userSkill.updateMany({ where: { id, userId }, data: data(skill) }))
    .count === 1;

export const deleteUserSkill = async (userId: string, id: string): Promise<boolean> =>
  (await database().userSkill.deleteMany({ where: { id, userId } })).count === 1;
