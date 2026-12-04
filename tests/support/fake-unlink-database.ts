/**
 * A database fake for the wearable Unlink tests: it records each deleteMany
 * and which of them ran inside one $transaction, in order.
 */
type DeleteCall = Readonly<{ table: string; where: unknown }>;

export const fakeUnlinkDatabase = (tables: readonly string[]) => {
  const transactions: DeleteCall[][] = [];
  const outside: DeleteCall[] = [];
  const client = {
    ...Object.fromEntries(
      tables.map((table) => [
        table,
        {
          deleteMany: (args: { where: unknown }): DeleteCall => {
            const call = { table, where: args.where };
            outside.push(call);
            return call;
          },
        },
      ]),
    ),
    $transaction: async (calls: readonly DeleteCall[]) => {
      transactions.push([...calls]);
      calls.forEach((call) => outside.splice(outside.indexOf(call), 1));
      return calls.map(() => ({ count: 1 }));
    },
  };
  return { database: () => client, transactions, outside };
};
