import "server-only";

import { getGoogleHealthHistoryBundle } from "@/features/google-health/connection";
import { getOuraHistoryBundle } from "@/features/oura/connection";
import { getWhoopHistoryBundle } from "@/features/whoop/connection";
import { getSubjectWhoopHistoryBundle } from "@/features/whoop/subject-connection";
import { database } from "@/infrastructure/database";
import { append } from "@/packages/audit/append";

import { readPersonalRecap as read } from "./recap-personal-reader";

export const readPersonalRecap = (
  actor: string,
  userId: string,
  dates: readonly string[],
  zone: string,
  subjectId?: string,
) =>
  read(
    {
      getOuraHistoryBundle,
      getWhoopHistoryBundle,
      getGoogleHealthHistoryBundle,
      getSubjectWhoopHistoryBundle,
      append: (input) => append(database(), input),
    },
    actor,
    userId,
    dates,
    zone,
    subjectId,
  );
