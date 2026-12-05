import type { PrismaClient } from "@/generated/prisma/client";

import { noteAnswerAudit } from "./answer-scope";
import { nextLink } from "./chain";
import { contentDigest, hashEvent } from "./hash";
import { digestKeyFor } from "./subject-keys";

export type AppendInput = {
  readonly actor: string;
  readonly sessionId: string;
  readonly subjectRef: string | null;
  readonly tool: string;
  readonly args: unknown;
  readonly result: unknown;
  readonly rowCount: number;
  /**
   * Whose audit key digests this row, when that is not `subjectRef`: the
   * person for their own data (`ownerKeyRef`), or one imported dataset
   * (`datasetKeyRef`). Left out, a row about a subject uses the subject's key
   * and any other row stays plain SHA-256.
   */
  readonly keyRef?: string;
};

export type AppendedEvent = {
  readonly seq: bigint;
  readonly hash: string;
  /** Plain SHA-256, or HMAC-SHA256 under the subject's key (the row's `digestScheme`). */
  readonly argsSha256: string;
  readonly resultSha256: string;
};

/** What `appendInTransaction` needs of a Prisma transaction client. */
export type AuditTransaction = Pick<
  PrismaClient,
  "auditEvent" | "auditSubjectKey" | "subject" | "$executeRaw"
>;

/**
 * Appends one audit row inside a transaction the caller opened, after taking
 * the chain's advisory lock. The disclosure ledger (#140) uses it to write
 * its row and the paired audit row in one transaction. A row about a subject
 * that is not synthetic, or with a `keyRef`, digests its content under that
 * key (`subject-keys.ts`), so deleting its owner leaves nothing to guess against.
 */
export const appendInTransaction = async (
  tx: AuditTransaction,
  input: AppendInput,
): Promise<AppendedEvent> => {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('audit_events'))`;
  const { scheme, key } = await digestKeyFor(tx, input.keyRef ?? input.subjectRef);
  const argsSha256 = contentDigest(key, input.args);
  const resultSha256 = contentDigest(key, input.result);
  const last = await tx.auditEvent.findFirst({ orderBy: { seq: "desc" } });
  const { seq, prevHash } = nextLink(last);
  const ts = new Date();
  const hash = hashEvent({
    actor: input.actor,
    args_sha256: argsSha256,
    digest_scheme: scheme,
    prev_hash: prevHash,
    result_sha256: resultSha256,
    row_count: input.rowCount,
    seq: Number(seq),
    session_id: input.sessionId,
    subject_ref: input.subjectRef,
    tool: input.tool,
    ts: ts.toISOString(),
  });

  await tx.auditEvent.create({
    data: {
      seq,
      ts,
      actor: input.actor,
      sessionId: input.sessionId,
      subjectRef: input.subjectRef,
      tool: input.tool,
      argsSha256,
      resultSha256,
      rowCount: input.rowCount,
      digestScheme: scheme,
      prevHash,
      hash,
    },
  });

  noteAnswerAudit(input.sessionId, seq);
  return { seq, hash, argsSha256, resultSha256 };
};

export const append = async (
  client: PrismaClient,
  input: AppendInput,
): Promise<AppendedEvent> =>
  client.$transaction(async (tx) => appendInTransaction(tx, input));
