// What `ensureAppUser` does when creating the row fails. Synthetic ids, and a
// stand-in for the one Prisma client; the race itself is in the live test.
import { afterEach, describe, expect, test } from "bun:test";

import { Prisma } from "@/generated/prisma/client";

import { ensureAppUser } from "./current-user";

const HOLDER = globalThis as unknown as Record<string, unknown>;
const KEY = "__twinLlmPrismaClient";
const before = HOLDER[KEY];

const withUser = (failure: Error, held: { id: string } | null): string[] => {
  const asked: string[] = [];
  HOLDER[KEY] = {
    user: {
      upsert: async () => {
        throw failure;
      },
      findUnique: async (query: { where: { clerkId: string } }) => {
        asked.push(query.where.clerkId);
        return held;
      },
    },
  };
  return asked;
};

const known = (code: string): Error =>
  new Prisma.PrismaClientKnownRequestError("synthetic", { code, clientVersion: "test" });

afterEach(() => {
  if (before === undefined) delete HOLDER[KEY];
  else HOLDER[KEY] = before;
});

describe("ensureAppUser when the row cannot be created", () => {
  test("another call made it first: that user is returned", async () => {
    const asked = withUser(known("P2002"), { id: "made-by-the-other-call" });
    expect(await ensureAppUser("synthetic-user")).toEqual({
      id: "made-by-the-other-call",
    });
    expect(asked).toEqual(["synthetic-user"]);
  });

  test("a unique error with no such user is still an error", async () => {
    const failure = known("P2002");
    withUser(failure, null);
    await expect(ensureAppUser("synthetic-user")).rejects.toBe(failure);
  });

  test("any other error is passed on, without a second look", async () => {
    for (const failure of [known("P1001"), new Error("connection lost")]) {
      const asked = withUser(failure, { id: "not-used" });
      await expect(ensureAppUser("synthetic-user")).rejects.toBe(failure);
      expect(asked).toEqual([]);
    }
  });
});
