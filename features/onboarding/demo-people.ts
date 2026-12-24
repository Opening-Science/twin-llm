import "server-only";

import { database } from "@/infrastructure/database";
import { dataMode } from "@/infrastructure/data-mode";
import { DEMO_SUBJECT_WHERE } from "@/packages/query-tools/synthetic-display";

/**
 * How many synthetic people the demo choice can explore: the demo cohorts
 * (`DEMO_COHORTS`), the Mac app's own among them (`bun run demo:load`). One
 * count; no row is read. "personal" in personal mode, "unread" when the count
 * fails, as `demoAvailable` expects (#477).
 */
export const countDemoPeople = async (): Promise<number | "personal" | "unread"> => {
  if (dataMode() !== "synthetic") return "personal";
  try {
    return await database().subject.count({ where: DEMO_SUBJECT_WHERE });
  } catch (error) {
    console.error(
      "[onboarding] synthetic people could not be counted",
      error instanceof Error ? error.name : typeof error,
    );
    return "unread";
  }
};
