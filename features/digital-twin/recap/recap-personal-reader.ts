import { type Bundle } from "fhir/r4";

import { type HistoryWindow } from "@/features/wearables/snapshot-history";
import { personalReadEvent } from "@/infrastructure/personal-read-audit";
import { type AppendInput } from "@/packages/audit/append";

import { entriesByDay } from "../day/data/your-day-personal-range";
import { connectedDayObservations } from "../day/data/your-day-personal-observations";
import { personalRecapDays, type PersonalRecapDay } from "./recap-personal";
import {
  ouraSleepPeriods,
  whoopSleepPeriods,
  whoopWorkouts,
} from "./recap-personal-history";

/**
 * Reads a person's own Twin Recap (#1034): every stored sync that can hold a
 * day of `dates` (#1053), not only the latest, so long periods have no false
 * gaps. Each bundle is split by day once, as Your Day's range does, and the
 * read is audited even when it fails partway.
 */

export type PersonalRecapDeps = Readonly<{
  getOuraHistoryBundle: (userId: string, window: HistoryWindow) => Promise<unknown>;
  getWhoopHistoryBundle: (userId: string, window: HistoryWindow) => Promise<unknown>;
  getGoogleHealthHistoryBundle: (
    userId: string,
    window: HistoryWindow,
  ) => Promise<unknown>;
  getSubjectWhoopHistoryBundle: (
    userId: string,
    subjectId: string,
    window: HistoryWindow,
  ) => Promise<unknown>;
  append: (input: AppendInput) => Promise<unknown>;
}>;

const isBundle = (value: unknown): value is Bundle =>
  typeof value === "object" &&
  value !== null &&
  Reflect.get(value, "resourceType") === "Bundle";

/** One row per date, in order: the owner's devices, or a scan subject's linked WHOOP. */
export async function readPersonalRecap(
  deps: PersonalRecapDeps,
  actor: string,
  userId: string,
  dates: readonly string[],
  zone: string,
  subjectId?: string,
): Promise<readonly PersonalRecapDay[]> {
  const first = dates[0];
  const last = dates.at(-1);
  if (first === undefined || last === undefined) return [];
  const window = { from: first, to: last };
  const inRange = new Set(dates);
  let rowCount = 0;
  try {
    const bundles: readonly (readonly [unknown, string])[] = subjectId
      ? [[await deps.getSubjectWhoopHistoryBundle(userId, subjectId, window), "WHOOP"]]
      : await Promise.all([
          deps.getOuraHistoryBundle(userId, window).then((b) => [b, "Oura"] as const),
          deps.getWhoopHistoryBundle(userId, window).then((b) => [b, "WHOOP"] as const),
          deps
            .getGoogleHealthHistoryBundle(userId, window)
            .then((b) => [b, "Google Health"] as const),
        ]);
    const byDay = new Map<string, ReturnType<typeof connectedDayObservations>>();
    for (const [bundle, source] of bundles) {
      if (!isBundle(bundle)) continue;
      for (const [day, entry] of entriesByDay(bundle, inRange)) {
        const rows = connectedDayObservations(
          { resourceType: "Bundle", type: "collection", entry },
          source,
          day,
          zone,
        );
        rowCount += rows.length;
        byDay.set(day, [...(byDay.get(day) ?? []), ...rows]);
      }
    }
    const periods = bundles.flatMap(([bundle, source]) =>
      source === "Oura"
        ? ouraSleepPeriods(bundle, zone)
        : source === "WHOOP"
          ? whoopSleepPeriods(bundle, zone)
          : [],
    );
    const periodsByDay = Map.groupBy(periods, (period) => period.day);
    const workoutsByDay = Map.groupBy(
      bundles.flatMap(([bundle, source]) =>
        source === "WHOOP" ? whoopWorkouts(bundle, zone) : [],
      ),
      (workout) => workout.day,
    );
    return dates.map(
      (day) =>
        personalRecapDays(
          [day],
          byDay.get(day) ?? [],
          periodsByDay.get(day) ?? [],
          zone,
          workoutsByDay.get(day) ?? [],
        )[0]!,
    );
  } finally {
    await deps.append(personalReadEvent({ actor, purpose: "twin-recap", rowCount }));
  }
}
