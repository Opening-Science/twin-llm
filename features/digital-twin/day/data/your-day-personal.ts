import "server-only";

import { getLatestGoogleHealthBundle } from "@/features/google-health/connection";
import { getLatestOuraBundle } from "@/features/oura/connection";
import { getLatestWhoopBundle } from "@/features/whoop/connection";
import { database } from "@/infrastructure/database";
import {
  readPersonalDayObservations,
  readPersonalObservationPage,
} from "@/infrastructure/personal-data-store";
import { append } from "@/packages/audit/append";

import {
  readPersonalRange as readRange,
  type PersonalRangeDeps,
} from "./your-day-personal-range";
import {
  readPersonalReplay as readReplay,
  type PersonalReplayDeps,
} from "./your-day-personal-reader";

const deps: PersonalReplayDeps & PersonalRangeDeps = {
  readPersonalDayObservations,
  readPersonalObservationPage,
  getLatestOuraBundle,
  getLatestWhoopBundle,
  getLatestGoogleHealthBundle,
  append: (input) => append(database(), input),
};

export const readPersonalReplay = (
  actor: string,
  userId: string,
  day: string,
  zone: string,
) => readReplay(deps, actor, userId, day, zone);

export const readPersonalRange = (
  actor: string,
  userId: string,
  days: readonly string[],
  zone: string,
) => readRange(deps, actor, userId, days, zone);
