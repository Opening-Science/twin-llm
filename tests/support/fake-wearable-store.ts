/**
 * A stateful database fake for the wearable sync and Unlink race (PR #998):
 * one connection table and one snapshot table, with the calls the sync
 * writes and Unlink make. Each call runs at once, in the order the test
 * awaits it, so a test plays the interleaving step by step.
 */
type Row = Readonly<Record<string, unknown>>;
type Where = Readonly<Record<string, unknown>>;

const matches = (row: Row, where: Where): boolean =>
  Object.entries(where).every(([field, value]) => row[field] === value);

const table = () => {
  const rows: Row[] = [];
  const keep = (where: Where) => {
    const kept = rows.filter((row) => !matches(row, where));
    const count = rows.length - kept.length;
    rows.splice(0, rows.length, ...kept);
    return { count };
  };
  return {
    rows,
    delegate: {
      findUnique: async (args: { where: Where }) =>
        rows.find((row) => matches(row, args.where)) ?? null,
      create: async (args: { data: Row }) => {
        rows.push({ ...args.data });
        return args.data;
      },
      updateMany: async (args: { where: Where; data: Row }) => {
        const hits = rows.filter((row) => matches(row, args.where));
        hits.forEach((row) =>
          rows.splice(rows.indexOf(row), 1, { ...row, ...args.data }),
        );
        return { count: hits.length };
      },
      deleteMany: async (args: { where: Where }) => keep(args.where),
    },
  };
};

export const fakeWearableStore = (connectionTable: string, snapshotTable: string) => {
  const connections = table();
  const snapshots = table();
  const client: Record<string, unknown> = {
    [connectionTable]: connections.delegate,
    [snapshotTable]: snapshots.delegate,
  };
  client.$transaction = async (
    work: ((tx: unknown) => Promise<unknown>) | readonly Promise<unknown>[],
  ) => (typeof work === "function" ? work(client) : Promise.all(work));

  return {
    database: () => client,
    /** Links the account as the OAuth callback does: a new row id each time. */
    link: async (userId: string, id: string) => {
      await connections.delegate.create({
        data: { id, userId, accessTokenEnc: `sealed-${id}`, lastSyncAt: null },
      });
      return { id, userId };
    },
    connections: (): readonly Row[] => [...connections.rows],
    snapshots: (): readonly Row[] => [...snapshots.rows],
  };
};
