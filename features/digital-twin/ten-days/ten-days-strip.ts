import { formatNumber } from "@/infrastructure/format-measure";
import { chartSeries } from "@/packages/query-tools/replay/at-time";
import {
  localDayBounds,
  localInstant,
  minutesBetween,
} from "@/packages/query-tools/replay/local-time";
import { type NightSummary } from "@/packages/query-tools/replay/nights";
import { type ReplayDay } from "@/packages/query-tools/replay/replay-day";
import {
  type PersonRecord,
  type ZoneId,
  zoneMinutes,
} from "@/packages/query-tools/replay/zones";

import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";

const COPY = YOUR_TEN_DAYS_COPY;

/**
 * The selected day's heart rate as a small strip, and its minutes in each
 * heart-rate zone, worked out on the server so the browser gets a few
 * hundred numbers instead of whole days. Pure. Minutes count from local
 * midnight, so a daylight-saving day is 23 or 25 hours long, not 24.
 */

export type StripPoint = Readonly<{ min: number; value: number }>;

export type DayStrip = Readonly<{
  day: string;
  /** Length of the local day in minutes: 1380, 1440 or 1500. */
  length: number;
  /** Runs of readings; a gap between two runs is never bridged. */
  segments: readonly (readonly StripPoint[])[];
  /** The night before waking, clipped to the day. */
  night: Readonly<{ from: number; to: number }> | null;
  /** Local 00:00, 06:00, 12:00 and 18:00 on this day, and the next midnight. */
  ticks: readonly Readonly<{ min: number; label: string }>[];
  /** The lowest reading in that night. */
  low: StripPoint | null;
  /** The highest reading of the day. */
  high: StripPoint | null;
  zones:
    | Readonly<{
        state: "available";
        minutes: Readonly<Record<ZoneId, number>>;
        rule: string;
        maxText: string;
      }>
    | Readonly<{ state: "unavailable"; text: string }>;
}>;

export const dayStrip = (
  day: ReplayDay | null,
  summary: NightSummary,
  person: PersonRecord | null,
): DayStrip => {
  const bounds = localDayBounds(summary.day, summary.time_zone);
  const at = (iso: string) => Math.round(minutesBetween(bounds.start, new Date(iso)));
  const length = Math.round(bounds.hours * 60);
  const segments =
    day === null
      ? []
      : chartSeries(day, { stream: "heart_rate" }).segments.map((run) =>
          run.map((reading) => ({ min: at(reading.at), value: reading.value })),
        );
  const low = summary.lowest_night_heart_rate;
  const peak = summary.peak_heart_rate;
  const zones = day === null || person === null ? null : zoneMinutes(day, person);
  const ticks = [
    ...["00:00", "06:00", "12:00", "18:00"].map((label) => ({
      min: at(localInstant(summary.day, label, summary.time_zone).toISOString()),
      label,
    })),
    { min: length, label: "24:00" },
  ];
  return {
    day: summary.day,
    length,
    segments,
    ticks,
    night:
      summary.night === null
        ? null
        : {
            from: Math.max(0, at(summary.night.from)),
            to: Math.min(length, at(summary.night.to)),
          },
    low:
      low.state === "available" && low.at !== null
        ? { min: at(low.at), value: low.value }
        : null,
    high:
      peak.state === "available" && peak.at !== null
        ? { min: at(peak.at), value: peak.value }
        : null,
    zones:
      zones === null
        ? {
            state: "unavailable",
            text: day === null ? COPY.zonesNoHeartRate : COPY.zonesNoAge,
          }
        : zones.state === "available"
          ? {
              state: "available",
              minutes: {
                light: Math.round(zones.minutes.light),
                moderate: Math.round(zones.minutes.moderate),
                intense: Math.round(zones.minutes.intense),
                very_intense: Math.round(zones.minutes.very_intense),
              },
              rule: zones.rule.text,
              maxText: COPY.zonesMax(
                formatNumber(zones.estimated_max_heart_rate_per_min, 0),
                zones.age_years,
              ),
            }
          : {
              state: "unavailable",
              text:
                zones.reason === "no_heart_rate"
                  ? COPY.zonesNoHeartRate
                  : COPY.zonesNoAge,
            },
  };
};
