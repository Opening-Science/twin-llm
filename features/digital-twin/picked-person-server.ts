import "server-only";

import { database } from "@/infrastructure/database";
import {
  cipherForUser,
  PersonalDataLockedError,
} from "@/infrastructure/field-cipher-runtime";

import { resolvePickedPerson, type PickedPerson } from "./picked-person";
import { firstName } from "./recap/recap-copy";

/**
 * The person picked on Your Twin, looked up among this user's own scan
 * subjects only. The first name opens with the user's key; a locked vault
 * leaves it null and the screen says "this person".
 */
export const pickedPerson = (
  userId: string,
  subject: string | undefined,
): Promise<PickedPerson> =>
  resolvePickedPerson(subject, async (id) => {
    const row = await database().vitronicSubject.findFirst({
      where: { id, userId },
      select: { id: true, label: true, isSelf: true },
    });
    if (!row) return null;
    if (row.isSelf) return { id: row.id, isSelf: true, name: null };
    try {
      const cipher = await cipherForUser(userId);
      return {
        id: row.id,
        isSelf: false,
        name: firstName(cipher.openText("vitronic_subjects", "label", row.id, row.label)),
      };
    } catch (error) {
      if (error instanceof PersonalDataLockedError)
        return { id: row.id, isSelf: false, name: null };
      throw error;
    }
  });

/** Whether one of this user's scanned people is marked as themselves. */
export const hasSelfSubject = async (userId: string): Promise<boolean> =>
  (await database().vitronicSubject.count({ where: { userId, isSelf: true } })) > 0;
