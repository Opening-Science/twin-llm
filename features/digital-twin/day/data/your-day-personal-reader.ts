import { type HistoryWindow } from "@/features/wearables/snapshot-history";
import { personalReadEvent } from "@/infrastructure/personal-read-audit";
import { type AppendInput } from "@/packages/audit/append";
import { activityIntervals } from "@/packages/query-tools/replay/activity-intervals";
import { dayAfter, localDayBounds } from "@/packages/query-tools/replay/local-time";

import {
  connectedDayObservations,
  connectedObservations,
  importedDayObservations,
  type ImportedDayObservation,
} from "./your-day-personal-observations";
import { type YourDayDemo } from "./your-day-replay-demo";

const ROW_LIMIT = 5000;

export type PersonalReplayDeps = Readonly<{
  readPersonalDayObservations: (
    userId: string,
    start: Date,
    end: Date,
    take: number,
  ) => Promise<readonly ImportedDayObservation[]>;
  getOuraHistoryBundle: (userId: string, window: HistoryWindow) => Promise<unknown>;
  getWhoopHistoryBundle: (userId: string, window: HistoryWindow) => Promise<unknown>;
  getGoogleHealthHistoryBundle: (
    userId: string,
    window: HistoryWindow,
  ) => Promise<unknown>;
  append: (input: AppendInput) => Promise<unknown>;
}>;

export async function readPersonalReplay(
  deps: PersonalReplayDeps,
  actor: string,
  userId: string,
  day: string,
  zone: string,
) {
  const bounds = localDayBounds(day, zone);
  const start = new Date(Math.min(bounds.start.getTime(), Date.parse(day)));
  const end = new Date(Math.max(bounds.end.getTime(), Date.parse(dayAfter(day))));
  // Every stored sync that can hold this day, not only the latest (#1053).
  const window = { from: day, to: day };
  const [imported, oura, whoop, google] = await Promise.all([
    deps.readPersonalDayObservations(userId, start, end, ROW_LIMIT + 1),
    deps.getOuraHistoryBundle(userId, window),
    deps.getWhoopHistoryBundle(userId, window),
    deps.getGoogleHealthHistoryBundle(userId, window),
  ]);
  if (imported.length > ROW_LIMIT) throw new Error("PersonalReplayRowLimit");
  const observations = [
    ...importedDayObservations(imported, day, zone),
    ...connectedDayObservations(oura, "Oura", day, zone),
    ...connectedDayObservations(whoop, "WHOOP", day, zone),
    ...connectedDayObservations(google, "Google Health", day, zone),
  ];
  const activity = activityIntervals(
    [...connectedObservations(oura), ...connectedObservations(google)].map(
      ({ resource }) => resource,
    ),
    day,
    zone,
  );
  await deps.append(
    personalReadEvent({
      actor,
      purpose: "day-replay",
      rowCount: observations.length + activity.length,
    }),
  );
  const selection = { subject_ref: "personal", day, time_zone: zone };
  return {
    selection,
    notice: null,
    events: [],
    phases: [],
    chartData: {
      activity,
      day: {
        ...selection,
        origin: "recorded",
        notice: null,
        readings: [],
        events: [],
        narrations: [],
      },
    },
    observations,
  } satisfies YourDayDemo;
}
