import { createHash, createHmac } from "node:crypto";

export const GENESIS_PREV_HASH = "0".repeat(64);

/**
 * How a row's `args_sha256` and `result_sha256` were made. `sha256`: plain
 * SHA-256 of the canonical JSON, which anyone can recompute from a guess, so a
 * short input (a date, a name, an id) is recoverable from it. Every row before
 * the digest scheme existed is one. `hmac-sha256-subject-v1`: HMAC-SHA256
 * under the subject's audit key (`subject-keys.ts`); once that key is
 * destroyed, a guess can no longer be checked.
 */
export const PLAIN_DIGEST = "sha256";
export const SUBJECT_KEY_DIGEST = "hmac-sha256-subject-v1";
export const DIGEST_SCHEMES = [PLAIN_DIGEST, SUBJECT_KEY_DIGEST] as const;
export type DigestScheme = (typeof DIGEST_SCHEMES)[number];

export type CanonicalAuditEvent = {
  readonly actor: string;
  readonly args_sha256: string;
  /** Left out or "sha256" for a plain row; in the hash only when it is not. */
  readonly digest_scheme?: string;
  readonly prev_hash: string;
  readonly result_sha256: string;
  readonly row_count: number;
  readonly seq: number;
  readonly session_id: string;
  readonly subject_ref: string | null;
  readonly tool: string;
  readonly ts: string;
};

const sortKeysDeep = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = sortKeysDeep(record[key]);
    }
    return sorted;
  }
  return value;
};

export const toCanonicalJson = (value: unknown): string =>
  JSON.stringify(sortKeysDeep(value));

export const sha256Hex = (input: string): string =>
  createHash("sha256").update(input, "utf8").digest("hex");

export const hmacSha256Hex = (key: Uint8Array, input: string): string =>
  createHmac("sha256", key).update(input, "utf8").digest("hex");

/**
 * The digest of one audit value: plain SHA-256 without a key, HMAC-SHA256
 * under the subject's key with one. Both are 64 hex characters.
 */
export const contentDigest = (key: Uint8Array | null, value: unknown): string =>
  key === null
    ? sha256Hex(toCanonicalJson(value))
    : hmacSha256Hex(key, toCanonicalJson(value));

/**
 * One link of a hash chain: SHA-256 of the previous row's hash followed by
 * the row's canonical JSON. The audit log and the disclosure ledger (#140)
 * both hash their rows with this (`chain.ts`).
 */
export const hashLink = (
  prevHash: string,
  canonical: Readonly<Record<string, unknown>>,
): string => sha256Hex(prevHash + toCanonicalJson(canonical));

/**
 * A row's hash. `digest_scheme` joins the canonical JSON only when it is not
 * plain, so rows written before it existed keep their hashes and a keyed row
 * cannot be relabelled as plain without breaking the chain.
 */
export const hashEvent = (event: CanonicalAuditEvent): string => {
  const { digest_scheme: scheme, ...plain } = event;
  return hashLink(
    event.prev_hash,
    scheme === undefined || scheme === PLAIN_DIGEST
      ? plain
      : { ...plain, digest_scheme: scheme },
  );
};
