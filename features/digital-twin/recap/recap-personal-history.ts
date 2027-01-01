import type { Bundle, Observation } from "fhir/r4";

import { NEVER_A_NIGHT } from "@/infrastructure/night-sleep";
import { localClock } from "@/packages/query-tools/replay/local-time";

import {
  type PersonalRecapDay,
  RECAP_KINDS,
  type RecapDevice,
  type SleepPeriod,
  type Workout,
} from "./recap-personal";
import { type RecapDay } from "./recap-demo";

/**
 * Real-data steps 2 and 3 for Twin Recap (#1034): the days a person's own
 * Recap is read over, and how their rows become the story's history. Pure.
 */

/** How far back a personal Recap reads: enough for the six-month period and the stretch before it. */
export const RECAP_HISTORY_DAYS = 400;

/** `count` local days ending on `today` (YYYY-MM-DD), oldest first. */
export const recapDates = (today: string, count: number = RECAP_HISTORY_DAYS): string[] =>
  Array.from({ length: count }, (_, index) => {
    const at = new Date(`${today}T12:00:00Z`);
    at.setUTCDate(at.getUTCDate() - (count - 1 - index));
    return at.toISOString().slice(0, 10);
  });

/** A reading: any value but the date, where no walks or runs is not one. */
const hasData = (day: RecapDay) =>
  Object.entries(day).some(
    ([key, value]) =>
      key !== "date" &&
      value !== null &&
      value !== undefined &&
      !(Array.isArray(value) && value.length === 0),
  );

/**
 * The history the story is built from: every day up to the last one with
 * any reading, so a device that stopped syncing still shows its last weeks
 * rather than an empty period. Gaps before that stay gaps.
 */
export const personalHistory = (
  rows: readonly PersonalRecapDay[],
): readonly RecapDay[] => {
  const days = rows.map((row) => row.day);
  const last = days.findLastIndex(hasData);
  return last < 0 ? [] : days.slice(0, last + 1);
};

/** The devices the history's numbers came from, in the adapter's order, for the receipts. */
export const recapDevices = (
  rows: readonly PersonalRecapDay[],
): readonly RecapDevice[] => {
  const used = new Set(
    rows.flatMap((row) => RECAP_KINDS.map((kind) => row.sources[kind])),
  );
  return (["Oura", "WHOOP", "Google Health", "imported"] as const).filter((device) =>
    used.has(device),
  );
};

const OURA = "http://opentwin.ch/fhir/CodeSystem/oura";

/**
 * Oura's sleeps from its bundle, for the bedtime card: each sleep's start and
 * end as Oura sent them, counted for the local day it ends on. What Oura calls
 * a nap or a rest, or has deleted, is marked, so it never counts as the night. Oura, imported sleep and WHOOP give
 * bedtimes in recap-personal; Google Health is not read here.
 */
export const ouraSleepPeriods = (bundle: unknown, zone: string): readonly SleepPeriod[] =>
  ((bundle as Bundle | null)?.entry ?? []).flatMap((entry): SleepPeriod[] => {
    const o = entry.resource as Observation | undefined;
    if (o?.resourceType !== "Observation") return [];
    const isSleep = (o.code.coding ?? []).some(
      (c) => c.system === OURA && c.code === "sleep-score",
    );
    const start = o.effectivePeriod?.start;
    const end = o.effectivePeriod?.end;
    if (!isSleep || !start || !end || Date.parse(end) <= Date.parse(start)) return [];
    return [
      {
        device: "Oura",
        day: localClock(new Date(end), zone).day,
        start,
        end,
        ...(NEVER_A_NIGHT.has(o.code.text) ? { nap: true as const } : {}),
      },
    ];
  });

const WHOOP = "http://opentwin.ch/fhir/CodeSystem/whoop";

/**
 * WHOOP's main sleeps from its bundle, for the bedtime card: the sleep-period
 * Observations the WHOOP adapter adds (whoop-sleep-period.ts), which already
 * leave naps out. Each counts for the local day it ends on, as Oura's do.
 */
export const whoopSleepPeriods = (
  bundle: unknown,
  zone: string,
): readonly SleepPeriod[] =>
  ((bundle as Bundle | null)?.entry ?? []).flatMap((entry): SleepPeriod[] => {
    const o = entry.resource as Observation | undefined;
    if (o?.resourceType !== "Observation") return [];
    const isPeriod = (o.code.coding ?? []).some(
      (c) => c.system === WHOOP && c.code === "sleep-period",
    );
    const start = o.effectivePeriod?.start;
    const end = o.effectivePeriod?.end;
    if (!isPeriod || !start || !end || Date.parse(end) <= Date.parse(start)) return [];
    return [{ device: "WHOOP", day: localClock(new Date(end), zone).day, start, end }];
  });

/**
 * WHOOP's workouts from its bundle: each workout's length from its start and
 * end, counted for the local day it starts on, with its sport name and its
 * distance when WHOOP has one. Workouts without both times, or ending first,
 * are left out.
 */
export const whoopWorkouts = (bundle: unknown, zone: string): readonly Workout[] =>
  ((bundle as Bundle | null)?.entry ?? []).flatMap((entry): Workout[] => {
    const o = entry.resource as Observation | undefined;
    if (o?.resourceType !== "Observation") return [];
    const isWorkout = (o.code.coding ?? []).some(
      (c) => c.system === WHOOP && c.code === "workout",
    );
    const start = Date.parse(o.effectivePeriod?.start ?? "");
    const end = Date.parse(o.effectivePeriod?.end ?? "");
    if (!isWorkout || !(end > start)) return [];
    return [
      {
        device: "WHOOP",
        day: localClock(new Date(start), zone).day,
        minutes: (end - start) / 60_000,
        sport: o.code.text?.trim().toLowerCase() || "workout",
        km: workoutKm(o),
      },
    ];
  });

/** A WHOOP workout's distance in kilometres, from its distance component in metres. */
const workoutKm = (o: Observation): number | null => {
  const metres = o.component?.find((c) =>
    (c.code.coding ?? []).some(
      (coding) => coding.system === WHOOP && coding.code === "workout-distance",
    ),
  )?.valueQuantity?.value;
  return typeof metres === "number" && metres >= 0 ? metres / 1000 : null;
};
