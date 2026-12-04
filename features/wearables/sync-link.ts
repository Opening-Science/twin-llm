import type { database } from "@/infrastructure/database";
import type { FieldCipher } from "@/infrastructure/field-cipher";

/**
 * The wearable link a sync started from (PR #998 review). Linking writes a
 * new row id and Unlink deletes the row, so the id names this link and no
 * later one. Every write a sync makes is an `updateMany` on that id, never an
 * upsert: when Unlink ran meanwhile, or Unlink and a fresh link, it matches
 * nothing and the sync stores nothing.
 */
export type SyncLink = Readonly<{ id: string; userId: string }>;

export const linkRow = (link: SyncLink) => ({ id: link.id, userId: link.userId });

/** Test seams for the sync writes; production uses the real client and cipher. */
export type SyncWritePorts = Readonly<{
  database?: typeof database;
  cipher?: (userId: string) => Promise<FieldCipher>;
  /** The provider's env-key token encryption (`token-crypto.ts`). */
  encrypt?: (plaintext: string) => string;
}>;
