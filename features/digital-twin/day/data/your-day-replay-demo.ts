import { personalBaseline } from "@/packages/query-tools/replay/baseline";
import {
  DEMO_PERSON_A,
  DEMO_REFERENCE_DAY,
  DEMO_TEN_DAYS,
  demoActivityObservations,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";
import { activityIntervals } from "@/packages/query-tools/replay/activity-intervals";
import { type ReplayDay } from "@/packages/query-tools/replay/replay-day";
import { storyPhases } from "@/packages/query-tools/replay/phases";
import { bandOf } from "@/packages/query-tools/replay/nights";
import { localInstant } from "@/packages/query-tools/replay/local-time";

import { YOUR_DAY_COPY } from "../../twin-page-copy";
import { replayTimeline, type TimelineEvent } from "../replay/your-day-replay-events";
import { type YourDayChartData } from "../charts/your-day-charts";
import { type DayObservation } from "../charts/your-day-observations";

const LAB_TIME = "08:40";
const REFERENCE = Date.parse(`${DEMO_REFERENCE_DAY}T00:00:00Z`);

/**
 * Synthetic morning lab results for the demo person, so a range has LDL and
 * CRP to chart and to show as particles. LDL drifts up slowly with a small
 * wobble; CRP sits low with a mild rise mid-October and a sharper one on the
 * reference day, the day the demo's heart rate is raised. The reference day
 * keeps its ferritin, and its LDL of 132 and CRP of 9, as before. A day with
 * nothing recorded gets no result.
 */
const demoLabs = (date: string) => {
  const offset = Math.round((Date.parse(`${date}T00:00:00Z`) - REFERENCE) / 86_400_000);
  const ldl = Math.round(132 + 0.6 * offset + 4 * Math.sin(0.9 * offset));
  const crp =
    Math.round(
      10 *
        (1.8 +
          7.2 * Math.exp(-(offset ** 2) / (2 * 1.5 ** 2)) +
          3 * Math.exp(-((offset + 15) ** 2) / 8)),
    ) / 10;
  return [
    ...(offset === 0
      ? ([["demo-ferritin", "2276-4", "Ferritin", "ng/mL", 45]] as const)
      : []),
    ["demo-ldl", "2089-1", "LDL cholesterol", "mg/dL", ldl],
    ["demo-crp", "1988-5", "C-reactive protein", "mg/L", crp],
  ] as const;
};

export const demoLabObservations = (day: ReplayDay): DayObservation[] =>
  day.readings.length === 0
    ? []
    : demoLabs(day.day).map(([id, code, label, unit, value]): DayObservation => ({
        id: `${id}:${day.day}`,
        sourceId: "demo-lab",
        source: YOUR_DAY_COPY.personal.demoLabSource,
        provenance: "measured",
        codeSystem: "http://loinc.org",
        code,
        label,
        unit,
        day: day.day,
        at: localInstant(day.day, LAB_TIME, day.time_zone).toISOString(),
        value,
        timing: "observation",
        interval_min: 0,
      }));

export type YourDayDemo = ReturnType<typeof replayTimeline> &
  Readonly<{ chartData: YourDayChartData; observations?: readonly DayObservation[] }>;

/** The days' replay timeline events and nothing else, by day: a range's whole track at once. */
export type RangeTimeline = Readonly<Record<string, readonly TimelineEvent[]>>;

export function demoRangeTimeline(days: readonly string[]): RangeTimeline {
  const history = demoReplayDays(DEMO_PERSON_A);
  return Object.fromEntries(
    history
      .filter((day) => days.includes(day.day))
      .map((day) => [
        day.day,
        replayTimeline(
          day,
          storyPhases(day, {
            restingBaseline: personalBaseline(history, day, "resting_heart_rate"),
          }),
        ).events,
      ]),
  );
}

/** The demo person's replay for the days asked, of those on record; the ten days by default. */
export function yourDayReplayFixtures(
  days: readonly string[] = DEMO_TEN_DAYS,
): readonly YourDayDemo[] {
  const history = demoReplayDays(DEMO_PERSON_A);
  return history
    .filter((day) => days.includes(day.day))
    .map((day) => {
      const restingBaseline = personalBaseline(history, day, "resting_heart_rate");
      return {
        ...replayTimeline(day, storyPhases(day, { restingBaseline })),
        observations: demoLabObservations(day),
        chartData: {
          day,
          activity: activityIntervals(
            demoActivityObservations(day),
            day.day,
            day.time_zone,
          ),
          bands: {
            resting_heart_rate: bandOf(restingBaseline),
            hrv_rmssd: bandOf(personalBaseline(history, day, "hrv_rmssd")),
          },
        },
      };
    });
}
