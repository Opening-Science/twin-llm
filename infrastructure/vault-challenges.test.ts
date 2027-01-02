import { describe, expect, test } from "bun:test";

import {
  ADD_CHALLENGE_MS,
  CHALLENGE_MS,
  createVaultChallenges,
} from "./vault-challenges";

const setup = () => {
  let at = 0;
  let count = 0;
  const challenges = createVaultChallenges(
    () => at,
    () => `challenge-${++count}`,
  );
  return { challenges, advance: (ms: number) => (at += ms) };
};

describe("one-time challenges", () => {
  test("good once, for the same person and use only", () => {
    const { challenges } = setup();
    const note = { id: "0123456789abcdef", prfInput: "AAAA" };
    const challenge = challenges.issue("actor-a", "add-passkey", note);
    expect(challenges.take("actor-b", "add-passkey", challenge)).toBe(null);
    expect(challenges.take("actor-a", "use-passkey", challenge)).toBe(null);
    expect(challenges.take("actor-a", "add-passkey", challenge)).toEqual({ note });
    expect(challenges.take("actor-a", "add-passkey", challenge)).toBe(null);
  });

  test("gone after two minutes", () => {
    const { challenges, advance } = setup();
    const challenge = challenges.issue("actor-a", "use-passkey");
    advance(CHALLENGE_MS);
    expect(challenges.take("actor-a", "use-passkey", challenge)).toBe(null);
  });

  test("adding has five minutes, for two touches", () => {
    const { challenges, advance } = setup();
    const first = challenges.issue("actor-a", "add-passkey");
    advance(ADD_CHALLENGE_MS - 1);
    const second = challenges.issue("actor-a", "add-passkey");
    expect(challenges.take("actor-a", "add-passkey", first)).not.toBe(null);
    advance(ADD_CHALLENGE_MS);
    expect(challenges.take("actor-a", "add-passkey", second)).toBe(null);
  });

  test("at most eight open per use, and a flood of one use leaves the others", () => {
    const { challenges } = setup();
    const adding = challenges.issue("actor-a", "add-device");
    const issued = Array.from({ length: 9 }, () =>
      challenges.issue("actor-a", "use-passkey"),
    );
    expect(challenges.take("actor-a", "use-passkey", issued[0] ?? "")).toBe(null);
    expect(challenges.take("actor-a", "use-passkey", issued[1] ?? "")).not.toBe(null);
    expect(challenges.take("actor-a", "add-device", adding)).not.toBe(null);
  });
});
