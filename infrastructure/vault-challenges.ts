import { randomBytes } from "node:crypto";

import { processSingleton } from "./process-singleton";

/**
 * One-time challenges for adding and using an extra unlocker. In this
 * process's memory only, each good for one answer within a few minutes, so an
 * answer recorded earlier or sent twice opens nothing. Adding also keeps
 * which entry the challenge was made for, so the page cannot pick its own.
 */

export const CHALLENGE_MS = 2 * 60_000;

/** Adding can need two touches, each with a minute of the browser's own. */
export const ADD_CHALLENGE_MS = 5 * 60_000;

const lifetime = (use: ChallengeUse): number =>
  use.startsWith("add-") ? ADD_CHALLENGE_MS : CHALLENGE_MS;

/** Open challenges per person and use; the oldest goes first. */
const MAX_OPEN = 8;

export type ChallengeUse = "add-passkey" | "add-device" | "use-passkey" | "use-device";

export type ChallengeNote = Readonly<{ id: string; prfInput: string | null }>;

type Open = Readonly<{
  challenge: string;
  use: ChallengeUse;
  note: ChallengeNote | null;
  expiresAt: number;
}>;

export type VaultChallenges = Readonly<{
  issue: (actorId: string, use: ChallengeUse, note?: ChallengeNote) => string;
  /** Uses a challenge up; null when it is unknown, used, expired or for something else. */
  take: (
    actorId: string,
    use: ChallengeUse,
    challenge: string,
  ) => Readonly<{ note: ChallengeNote | null }> | null;
}>;

export const createVaultChallenges = (
  now: () => number,
  random: () => string = () => randomBytes(32).toString("base64url"),
): VaultChallenges => {
  const open = new Map<string, readonly Open[]>();
  const live = (actorId: string): readonly Open[] =>
    (open.get(actorId) ?? []).filter((entry) => entry.expiresAt > now());
  return {
    issue: (actorId, use, note) => {
      const challenge = random();
      const mine = live(actorId);
      const sameUse = mine.filter((entry) => entry.use === use);
      const kept = sameUse.slice(-(MAX_OPEN - 1));
      open.set(actorId, [
        ...mine.filter((entry) => entry.use !== use),
        ...kept,
        { challenge, use, note: note ?? null, expiresAt: now() + lifetime(use) },
      ]);
      return challenge;
    },
    take: (actorId, use, challenge) => {
      const mine = live(actorId);
      const found = mine.find(
        (entry) => entry.use === use && entry.challenge === challenge,
      );
      open.set(
        actorId,
        mine.filter((entry) => entry !== found),
      );
      return found === undefined ? null : { note: found.note };
    },
  };
};

export const vaultChallenges: () => VaultChallenges = processSingleton(
  "__twinLlmVaultChallenges",
  () => createVaultChallenges(() => Date.now()),
);
