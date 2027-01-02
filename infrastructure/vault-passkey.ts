import { createHash, createPublicKey, timingSafeEqual, verify } from "node:crypto";

import { fromBase64Url } from "./vault-crypto";

/**
 * The checks on a passkey's answer (WebAuthn), for the fingerprint unlock.
 * Pure: bytes in, yes or no out; no key and no secret is kept or logged here.
 *
 * The data key itself is protected by the passkey's PRF output, which only
 * the right passkey can make. These checks come on top: the answer must be to
 * this server's own one-time challenge, from this site's address, with the
 * person verified (finger, face or the computer's password), and signed by
 * the key saved when the passkey was added. So a recorded answer is no use.
 *
 * The passkey is added from an unlocked page shortly after the passphrase was
 * typed, so the browser's word for its public key is taken and no
 * manufacturer's certificate is asked for.
 */

/** Browsers refuse a passkey for an address in numbers, so `localhost` is the only one. */
export const PASSKEY_RP_ID = "localhost";

export type PasskeyAlgorithm = -7 | -257;

const USER_PRESENT = 0x01;
const USER_VERIFIED = 0x04;
const AUTH_DATA_MIN = 37;

const sha256 = (bytes: Buffer | string): Buffer =>
  createHash("sha256").update(bytes).digest();

const sameBytes = (a: Buffer, b: Buffer): boolean =>
  a.length === b.length && timingSafeEqual(a, b);

type ClientData = Readonly<{ challenge: string }>;

/** The client data when it is of this type and from this origin, else null. */
const clientDataOf = (
  clientDataJSON: string,
  type: "webauthn.create" | "webauthn.get",
  origin: string,
): ClientData | null => {
  let raw: unknown;
  try {
    raw = JSON.parse(fromBase64Url(clientDataJSON).toString("utf8"));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const challenge: unknown = Reflect.get(raw, "challenge");
  return Reflect.get(raw, "type") === type &&
    Reflect.get(raw, "origin") === origin &&
    Reflect.get(raw, "crossOrigin") !== true &&
    Reflect.get(raw, "topOrigin") === undefined &&
    typeof challenge === "string"
    ? { challenge }
    : null;
};

/** For this site, with the person present and verified. */
const authDataHolds = (authData: Buffer): boolean => {
  if (authData.length < AUTH_DATA_MIN) return false;
  const flags = authData.readUInt8(32);
  return (
    sameBytes(authData.subarray(0, 32), sha256(PASSKEY_RP_ID)) &&
    (flags & USER_PRESENT) !== 0 &&
    (flags & USER_VERIFIED) !== 0
  );
};

const ALGORITHM_KEY: Readonly<Record<PasskeyAlgorithm, string>> = {
  [-7]: "ec",
  [-257]: "rsa",
};

const publicKeyOf = (spki: string, algorithm: PasskeyAlgorithm) => {
  try {
    const key = createPublicKey({
      key: fromBase64Url(spki),
      format: "der",
      type: "spki",
    });
    if (key.asymmetricKeyType !== ALGORITHM_KEY[algorithm]) return null;
    const curve = key.asymmetricKeyDetails?.namedCurve;
    return algorithm === -7 && curve !== "prime256v1" ? null : key;
  } catch {
    return null;
  }
};

export type PasskeyCreated = Readonly<{
  clientDataJSON: string;
  authenticatorData: string;
  publicKey: string;
  algorithm: PasskeyAlgorithm;
}>;

/** The challenge a new passkey answered, or null when any check fails. */
export const checkPasskeyCreated = (
  created: PasskeyCreated,
  origin: string,
): string | null => {
  const client = clientDataOf(created.clientDataJSON, "webauthn.create", origin);
  return client !== null &&
    authDataHolds(fromBase64Url(created.authenticatorData)) &&
    publicKeyOf(created.publicKey, created.algorithm) !== null
    ? client.challenge
    : null;
};

export type PasskeyAnswer = Readonly<{
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}>;

/** The challenge an answer claims, before its signature is checked; null when it is none of ours. */
export const challengeOfAnswer = (answer: PasskeyAnswer, origin: string): string | null =>
  clientDataOf(answer.clientDataJSON, "webauthn.get", origin)?.challenge ?? null;

/** True when the saved key signed this answer for this site with the person verified. */
export const passkeyAnswerHolds = (
  answer: PasskeyAnswer,
  saved: Readonly<{ publicKey: string; algorithm: PasskeyAlgorithm }>,
): boolean => {
  const authData = fromBase64Url(answer.authenticatorData);
  if (!authDataHolds(authData)) return false;
  const key = publicKeyOf(saved.publicKey, saved.algorithm);
  if (key === null) return false;
  const signed = Buffer.concat([authData, sha256(fromBase64Url(answer.clientDataJSON))]);
  try {
    return verify("sha256", signed, key, fromBase64Url(answer.signature));
  } catch {
    return false;
  }
};
