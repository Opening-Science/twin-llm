import { randomBytes } from "node:crypto";

import type { PrismaClient } from "@/generated/prisma/client";

import { PLAIN_DIGEST, SUBJECT_KEY_DIGEST } from "./hash";

/**
 * Crypto-shredding for the audit chain (docs/privacy-design.md 2.8). A row
 * about a subject digests its args and result with HMAC-SHA256 under that
 * subject's random key in `audit_subject_keys`. Deleting the key, which a
 * trigger does when the subject's row is deleted, leaves digests nobody can
 * check a guess against, while the chain still verifies: it hashes the stored
 * digests, never the args.
 *
 * The key ref is the row's `keyRef` when it has one (the person's own data,
 * an imported dataset), else its `subject_ref`. Plain SHA-256 stays for rows
 * with neither and for synthetic warehouse subjects, whose rows the evaluation
 * harness and the stored tool parts match by recomputing the digest from the
 * call (`features/chat/tool-parts.ts`).
 */

export const SUBJECT_KEY_BYTES = 32;

/**
 * The key ref for the person's own data with no subject ref: wearable tool
 * results, genome tools, imports before a dataset exists. Destroyed with the
 * person's `users` row (the actor is its `clerkId`).
 */
export const ownerKeyRef = (actor: string): string => `owner:${actor}`;

/** The key ref for rows about one imported dataset; destroyed with its row. */
export const datasetKeyRef = (datasetId: string): string => `dataset:${datasetId}`;

/** What `digestKeyFor` needs of a transaction. */
export type SubjectKeyTransaction = Pick<PrismaClient, "auditSubjectKey" | "subject">;

export type DigestKey =
  | Readonly<{ scheme: typeof PLAIN_DIGEST; key: null }>
  | Readonly<{ scheme: typeof SUBJECT_KEY_DIGEST; key: Uint8Array }>;

const PLAIN: DigestKey = { scheme: PLAIN_DIGEST, key: null };

/**
 * The digest scheme and key for a row about `subjectRef`. The key is made on
 * the subject's first row. Call it under the audit chain's lock, so two rows
 * for a new subject cannot make two keys.
 */
export const digestKeyFor = async (
  tx: SubjectKeyTransaction,
  subjectRef: string | null | undefined,
): Promise<DigestKey> => {
  if (subjectRef === null || subjectRef === undefined) return PLAIN;
  const warehouse = await tx.subject.findUnique({
    where: { subjectRef },
    select: { isSynthetic: true },
  });
  if (warehouse?.isSynthetic === true) return PLAIN;
  const row = await tx.auditSubjectKey.upsert({
    where: { subjectRef },
    create: { subjectRef, key: new Uint8Array(randomBytes(SUBJECT_KEY_BYTES)) },
    update: {},
    select: { key: true },
  });
  return { scheme: SUBJECT_KEY_DIGEST, key: row.key };
};

/**
 * Destroys the subject's audit key: the crypto-shred. The trigger of
 * migration `20261201120000_audit_subject_keys` does the same when the
 * subject's row is deleted; this is for a deletion that keeps that row or
 * that wants the shred in its own transaction. Its rows stay and still verify;
 * their digests can no longer be checked against a guess. True when a key
 * was there.
 */
export const destroySubjectKey = async (
  tx: Pick<PrismaClient, "auditSubjectKey">,
  subjectRef: string,
): Promise<boolean> =>
  (await tx.auditSubjectKey.deleteMany({ where: { subjectRef } })).count > 0;
