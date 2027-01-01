import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { PrismaClient } from "@/generated/prisma/client";

import { ensureAppUser, findAppUserId } from "./current-user";
import { postgresAdapter } from "./database-adapter";

/**
 * Several pages opened at once on a new database all ask for the same user
 * (they used to fail with a unique error). Synthetic ids only.
 *   RUN_LIVE=1 DATABASE_URL=<throwaway, migrated> bun test infrastructure/current-user.live.test.ts
 */

const runLive = Reflect.get(process.env, "RUN_LIVE") === "1";
const url = String(Reflect.get(process.env, "DATABASE_URL") ?? "");

/** Where `database()` keeps its one client; a client put here needs no other setting. */
const HOLDER = globalThis as unknown as Record<string, unknown>;
const KEY = "__twinLlmPrismaClient";

/** As many as the pages a person might open at once; repeated, as a race may not show in one go. */
const CALLS = 16;
const ROUNDS = 25;
const PREFIX = "first-user-live-";

describe.skipIf(!runLive)("the first user on a new database (RUN_LIVE=1)", () => {
  const before = HOLDER[KEY];
  const db = new PrismaClient({ adapter: postgresAdapter(url) });

  beforeAll(() => {
    HOLDER[KEY] = db;
  });

  afterAll(async () => {
    if (before === undefined) delete HOLDER[KEY];
    else HOLDER[KEY] = before;
    await db.user.deleteMany({ where: { clerkId: { startsWith: PREFIX } } });
    await db.$disconnect();
  });

  test("calls at once all get the same, single user", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const clerkId = `${PREFIX}${round}`;
      const users = await Promise.all(
        Array.from({ length: CALLS }, () => ensureAppUser(clerkId)),
      );
      expect(new Set(users.map((user) => user.id)).size).toBe(1);
      expect(await db.user.count({ where: { clerkId } })).toBe(1);
      expect(await findAppUserId(clerkId)).toBe(users[0]?.id ?? "missing");
    }
  });

  test("a later call gets the user that is already there", async () => {
    const first = await ensureAppUser(`${PREFIX}later`);
    expect(await ensureAppUser(`${PREFIX}later`)).toEqual(first);
  });
});
