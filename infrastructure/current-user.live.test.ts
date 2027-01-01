import { afterAll, describe, expect, test } from "bun:test";

import { ensureAppUser, findAppUserId } from "./current-user";
import { database } from "./database";

/**
 * Several pages opened at once on a new database all ask for the same user
 * (they used to fail with a unique error). Synthetic ids only.
 *   RUN_LIVE=1 DATABASE_URL=<throwaway, migrated> bun test infrastructure/current-user.live.test.ts
 */

const runLive = Reflect.get(process.env, "RUN_LIVE") === "1";

/** As many as the pages a person might open at once; repeated, as a race may not show in one go. */
const CALLS = 16;
const ROUNDS = 25;
const PREFIX = "first-user-live-";

describe.skipIf(!runLive)("the first user on a new database (RUN_LIVE=1)", () => {
  afterAll(() =>
    database().user.deleteMany({ where: { clerkId: { startsWith: PREFIX } } }),
  );

  test("calls at once all get the same, single user", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const clerkId = `${PREFIX}${round}`;
      const users = await Promise.all(
        Array.from({ length: CALLS }, () => ensureAppUser(clerkId)),
      );
      expect(new Set(users.map((user) => user.id)).size).toBe(1);
      expect(await database().user.count({ where: { clerkId } })).toBe(1);
      expect(await findAppUserId(clerkId)).toBe(users[0]?.id ?? "missing");
    }
  });

  test("a later call gets the user that is already there", async () => {
    const first = await ensureAppUser(`${PREFIX}later`);
    expect(await ensureAppUser(`${PREFIX}later`)).toEqual(first);
  });
});
