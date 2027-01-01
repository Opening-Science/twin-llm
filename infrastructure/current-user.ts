import "server-only";

import { Prisma } from "@/generated/prisma/client";

import { database } from "./database";

/**
 * Maps a Clerk identity to this app's own `users.id`.
 *
 * Rows are created lazily: `ensureAppUser` runs where a signed-in person first
 * writes something (starting a turn, connecting a source), and every read path
 * uses `findAppUserId`, which never writes. That keeps user creation in a few
 * known places and avoids a Clerk webhook and its signing secret.
 */

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

export const findAppUserId = async (clerkId: string): Promise<string | null> =>
  database()
    .user.findUnique({ where: { clerkId }, select: { id: true } })
    .then((row) => (row === null ? null : row.id));

/**
 * Pages opened at once on a new database can all try to create the same row.
 * One succeeds; the others get a unique error and read the row it made.
 */
export const ensureAppUser = async (
  clerkId: string,
): Promise<{ readonly id: string }> => {
  try {
    const row = await database().user.upsert({
      where: { clerkId },
      update: {},
      create: { clerkId },
      select: { id: true },
    });
    return { id: row.id };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const id = await findAppUserId(clerkId);
    if (id === null) throw error;
    return { id };
  }
};
