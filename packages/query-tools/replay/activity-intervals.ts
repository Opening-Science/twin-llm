import { SYSTEMS } from "@open-twin/fhir-core";
import { type Observation } from "fhir/r4";

import { localDayBounds } from "./local-time";

export const OURA_WORKOUT_INTENSITY =
  "http://opentwin.ch/fhir/StructureDefinition/oura-workout-intensity";

export type ActivityLevel = "light" | "moderate" | "vigorous";

const OURA = new Map<string, ActivityLevel>([
  ["easy", "light"],
  ["moderate", "moderate"],
  ["hard", "vigorous"],
]);
const GOOGLE = new Map<string, ActivityLevel>([
  ["LIGHTLY_ACTIVE", "light"],
  ["MODERATELY_ACTIVE", "moderate"],
  ["VERY_ACTIVE", "vigorous"],
]);

export type ActivityInterval = Readonly<{
  source: "Oura" | "Google Health";
  level: ActivityLevel;
  startMs: number;
  endMs: number;
}>;

const zonedTime = (time = "") =>
  /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(time) ? Date.parse(time) : Number.NaN;

export function activityIntervals(
  observations: readonly Observation[],
  day: string,
  zone: string,
): ActivityInterval[] {
  const { start, end } = localDayBounds(day, zone);
  const intervals = new Map<string, ActivityInterval>();
  for (const observation of observations) {
    const codings = observation.code.coding ?? [];
    const oura = codings.some(
      ({ system, code }) => system === SYSTEMS.OURA && code === "workout",
    );
    const google = codings.some(
      ({ system, code }) => system === SYSTEMS.GOOGLE_HEALTH && code === "activity-level",
    );
    if (!oura && !google) continue;

    const source = oura ? "Oura" : "Google Health";
    const code = oura
      ? observation.extension?.find(({ url }) => url === OURA_WORKOUT_INTENSITY)
          ?.valueString
      : observation.valueCodeableConcept?.coding?.find(
          ({ system }) => system === SYSTEMS.GOOGLE_HEALTH,
        )?.code;
    const level = code && (oura ? OURA : GOOGLE).get(code);
    if (!level) continue;
    const startMs = Math.max(
      start.getTime(),
      zonedTime(observation.effectivePeriod?.start),
    );
    const endMs = Math.min(end.getTime(), zonedTime(observation.effectivePeriod?.end));
    if (!(startMs < endMs)) continue;
    intervals.set(`${source}:${level}:${startMs}:${endMs}`, {
      source,
      level,
      startMs,
      endMs,
    });
  }
  return [...intervals.values()].sort(
    (a, b) => a.startMs - b.startMs || a.endMs - b.endMs,
  );
}
