import { personalBaseline } from "@/packages/query-tools/replay/baseline";
import {
  DEMO_PERSON_A,
  DEMO_TEN_DAYS,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";
import { storyPhases } from "@/packages/query-tools/replay/phases";
import { bandOf } from "@/packages/query-tools/replay/nights";
import { localInstant } from "@/packages/query-tools/replay/local-time";

import { YOUR_DAY_COPY } from "../../twin-page-copy";
import { replayTimeline } from "../replay/your-day-replay-events";
import { type YourDayChartData } from "../charts/your-day-charts";
import { type DayObservation } from "../charts/your-day-observations";

export type YourDayDemo = ReturnType<typeof replayTimeline> &
  Readonly<{ chartData: YourDayChartData; observations?: readonly DayObservation[] }>;

export function yourDayReplayFixtures(): readonly YourDayDemo[] {
  const history = demoReplayDays(DEMO_PERSON_A);
  return history
    .filter((day) => DEMO_TEN_DAYS.includes(day.day))
    .map((day) => {
      const restingBaseline = personalBaseline(history, day, "resting_heart_rate");
      return {
        ...replayTimeline(day, storyPhases(day, { restingBaseline })),
        observations:
          day.day === "2026-10-27"
            ? (
                [
                  ["demo-ferritin", "2276-4", "Ferritin", "ng/mL", 45],
                  ["demo-ldl", "2089-1", "LDL cholesterol", "mg/dL", 132],
                  ["demo-crp", "1988-5", "C-reactive protein", "mg/L", 9],
                ] as const
              ).map(([id, code, label, unit, value]): DayObservation => ({
                id,
                sourceId: "demo-lab",
                source: YOUR_DAY_COPY.personal.demoLabSource,
                provenance: "measured",
                codeSystem: "http://loinc.org",
                code,
                label,
                unit,
                day: day.day,
                at: localInstant(day.day, "08:40", day.time_zone).toISOString(),
                value,
                timing: "observation",
                interval_min: 0,
              }))
            : [],
        chartData: {
          day,
          bands: {
            resting_heart_rate: bandOf(restingBaseline),
            hrv_rmssd: bandOf(personalBaseline(history, day, "hrv_rmssd")),
          },
        },
      };
    });
}
