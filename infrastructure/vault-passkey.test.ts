import { describe, expect, test } from "bun:test";
import { generateKeyPairSync } from "node:crypto";

import { type AnswerOptions, syntheticPasskey } from "@/tests/support/synthetic-passkey";

import {
  challengeOfAnswer,
  checkPasskeyCreated,
  passkeyAnswerHolds,
} from "./vault-passkey";

const ORIGIN = "http://localhost:3000";
const CHALLENGE = "c3ludGhldGljLWNoYWxsZW5nZQ";
const INPUT = "c3ludGhldGljLWlucHV0";

describe("a new passkey", () => {
  const passkey = syntheticPasskey();
  const check = (options: AnswerOptions = {}) =>
    checkPasskeyCreated(passkey.create(CHALLENGE, INPUT, options), ORIGIN);

  test("returns the challenge it answered", () => {
    expect(check()).toBe(CHALLENGE);
  });

  test("refused from another port, for another name, unverified, framed or of another type", () => {
    expect(check({ origin: "http://localhost:3001" })).toBe(null);
    expect(check({ rpId: "twin.example.test" })).toBe(null);
    expect(check({ verified: false })).toBe(null);
    expect(check({ type: "webauthn.get" })).toBe(null);
    expect(check({ extra: { crossOrigin: true } })).toBe(null);
    expect(check({ extra: { topOrigin: "https://example.test" } })).toBe(null);
  });

  test("refused with a key that is not the algorithm it names", () => {
    const created = passkey.create(CHALLENGE, INPUT);
    expect(checkPasskeyCreated({ ...created, algorithm: -257 }, ORIGIN)).toBe(null);
    expect(checkPasskeyCreated({ ...created, publicKey: "AAAA" }, ORIGIN)).toBe(null);
    const other = generateKeyPairSync("ec", { namedCurve: "secp384r1" }).publicKey;
    const publicKey = other.export({ format: "der", type: "spki" }).toString("base64url");
    expect(checkPasskeyCreated({ ...created, publicKey }, ORIGIN)).toBe(null);
  });
});

describe("a passkey's answer", () => {
  const passkey = syntheticPasskey();
  const saved = passkey.create(CHALLENGE, INPUT);

  test("holds when the saved key signed it for this site", () => {
    const answer = passkey.get(CHALLENGE, INPUT);
    expect(challengeOfAnswer(answer, ORIGIN)).toBe(CHALLENGE);
    expect(passkeyAnswerHolds(answer, saved)).toBe(true);
  });

  test("fails for another key, changed bytes, no check of the person, or another site", () => {
    const answer = passkey.get(CHALLENGE, INPUT);
    expect(passkeyAnswerHolds(syntheticPasskey().get(CHALLENGE, INPUT), saved)).toBe(
      false,
    );
    const other = passkey.get("b3RoZXI", INPUT);
    expect(
      passkeyAnswerHolds({ ...answer, clientDataJSON: other.clientDataJSON }, saved),
    ).toBe(false);
    expect(passkeyAnswerHolds({ ...answer, signature: "AAAA" }, saved)).toBe(false);
    expect(passkeyAnswerHolds({ ...answer, authenticatorData: "AAAA" }, saved)).toBe(
      false,
    );
    expect(
      passkeyAnswerHolds(passkey.get(CHALLENGE, INPUT, { verified: false }), saved),
    ).toBe(false);
    expect(
      passkeyAnswerHolds(passkey.get(CHALLENGE, INPUT, { rpId: "other" }), saved),
    ).toBe(false);
    expect(
      challengeOfAnswer(passkey.get(CHALLENGE, INPUT, { origin: "http://x" }), ORIGIN),
    ).toBe(null);
    expect(challengeOfAnswer({ ...answer, clientDataJSON: "AAAA" }, ORIGIN)).toBe(null);
  });
});
