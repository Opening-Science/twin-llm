/**
 * An in-memory audit table, subject key table and warehouse subject lookup:
 * enough of a Prisma client for `append` and `verifyChain` in unit tests.
 * Pass it with `as never`, as the other audit tests do.
 */

export type MemoryAuditRow = {
  seq: bigint;
  ts: Date;
  actor: string;
  sessionId: string;
  subjectRef: string | null;
  tool: string;
  argsSha256: string;
  resultSha256: string;
  rowCount: number;
  digestScheme: string;
  prevHash: string;
  hash: string;
};

type Where = Readonly<{ where: Readonly<{ subjectRef: string }> }>;

export const memoryAuditDb = (
  options: Readonly<{ syntheticSubjects?: readonly string[] }> = {},
) => {
  const events: MemoryAuditRow[] = [];
  const keys = new Map<string, Uint8Array>();
  const synthetic = new Set(options.syntheticSubjects ?? []);
  const tables = {
    $executeRaw: async () => 0,
    auditEvent: {
      findFirst: async () => events.at(-1) ?? null,
      findMany: async () =>
        [...events].sort((a, b) => (a.seq < b.seq ? -1 : a.seq > b.seq ? 1 : 0)),
      create: async ({ data }: { data: MemoryAuditRow }) => {
        events.push({ ...data });
        return data;
      },
    },
    subject: {
      findUnique: async ({ where }: Where) =>
        synthetic.has(where.subjectRef) ? { isSynthetic: true } : null,
    },
    auditSubjectKey: {
      upsert: async ({ where, create }: Where & { create: { key: Uint8Array } }) => {
        const key = keys.get(where.subjectRef) ?? create.key;
        keys.set(where.subjectRef, key);
        return { key };
      },
      deleteMany: async ({ where }: Where) => ({
        count: keys.delete(where.subjectRef) ? 1 : 0,
      }),
    },
  };
  const client = {
    ...tables,
    $transaction: async <T>(work: (tx: typeof tables) => Promise<T>) => work(tables),
  };
  return { events, keys, client };
};
