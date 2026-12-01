import { describe, expect, test } from "bun:test";

import { fakeUnlinkDatabase } from "@/tests/support/fake-unlink-database";

import { disconnectWhoop } from "./connection";

const USER_ID = "user-synthetic-1";

describe("disconnectWhoop", () => {
  test("deletes the synced snapshots and the connection in one transaction", async () => {
    const fake = fakeUnlinkDatabase(["whoopSnapshot", "whoopConnection"]);
    await disconnectWhoop(USER_ID, { database: fake.database as never });

    expect(fake.transactions).toEqual([
      [
        { table: "whoopSnapshot", where: { userId: USER_ID } },
        { table: "whoopConnection", where: { userId: USER_ID } },
      ],
    ]);
    expect(fake.outside).toEqual([]);
  });
});
