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
import { MEASURES } from "@/packages/personal-data/wearable-measure-codes";

import { YOUR_DAY_COPY } from "../../twin-page-copy";
import { replayTimeline, type TimelineEvent } from "../replay/your-day-replay-events";
import { type YourDayChartData } from "../charts/your-day-charts";
import { type DayObservation } from "../charts/your-day-observations";

const LAB_TIME = "08:40";
const STOOL_TIME = "07:10";
const REFERENCE = Date.parse(`${DEMO_REFERENCE_DAY}T00:00:00Z`);

/**
 * A wider synthetic panel for the organ effects, taken every third day counted
 * from the reference day, so a range has several results to chart: each is an
 * Anchor marker in Anchor's own unit, so its chart maps to its organs. Values
 * are made up and ordinary. The samples are spread over the day, two or so at
 * a time, so their effects follow one another rather than all starting at the
 * morning draw: the stool sample first, then total cholesterol with the
 * morning draw, then the rest through the afternoon. The values below are the
 * reference day's; other days wobble a few percent.
 */
const REFERENCE_PANEL = [
  ["demo-calprotectin", "38445-3", "Calprotectin", "ug/g", 30, STOOL_TIME],
  ["demo-cholesterol", "2093-3", "Total cholesterol", "mg/dL", 185, LAB_TIME],
  ["demo-hdl", "2085-9", "HDL cholesterol", "mg/dL", 55, "10:15"],
  ["demo-triglycerides", "2571-8", "Triglycerides", "mg/dL", 110, "10:15"],
  ["demo-alt", "1742-6", "ALT", "U/L", 32, "11:30"],
  ["demo-ast", "1920-8", "AST", "U/L", 28, "11:30"],
  ["demo-ggt", "2324-2", "GGT", "U/L", 34, "13:20"],
  // g/dL, as labs report it: Your Day's charts show any g/L as mg/dL (7,200).
  ["demo-protein", "2885-2", "Total protein", "g/dL", 7.2, "13:20"],
  ["demo-sodium", "2951-2", "Sodium", "mmol/L", 140, "15:00"],
  ["demo-potassium", "2823-3", "Potassium", "mmol/L", 4.3, "15:00"],
  ["demo-shbg", "13967-5", "SHBG", "nmol/L", 40, "16:45"],
  ["demo-psa", "2857-1", "PSA", "ng/mL", 1.2, "16:45"],
  ["demo-lpa", "10835-7", "Lp(a)", "mg/dL", 20, "18:10"],
] as const;
const PANEL_EVERY_DAYS = 3;

/** The panel on a day `offset` days from the reference day: zero wobble on the reference day itself. */
const panelOn = (offset: number) =>
  REFERENCE_PANEL.map(([id, code, label, unit, value, time], index) => {
    const wobble = 0.04 * (Math.sin(0.9 * offset + index) - Math.sin(index));
    const decimals = Number.isInteger(value) ? 0 : 1;
    const scaled = Number((value * (1 + wobble)).toFixed(decimals));
    return [id, code, label, unit, scaled, time] as const;
  });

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
      ? ([["demo-ferritin", "2276-4", "Ferritin", "ng/mL", 45, LAB_TIME]] as const)
      : []),
    ["demo-ldl", "2089-1", "LDL cholesterol", "mg/dL", ldl, LAB_TIME],
    ["demo-crp", "1988-5", "C-reactive protein", "mg/L", crp, LAB_TIME],
    ...(offset % PANEL_EVERY_DAYS === 0 ? panelOn(offset) : []),
  ] as const;
};

export const demoLabObservations = (day: ReplayDay): DayObservation[] =>
  day.readings.length === 0
    ? []
    : demoLabs(day.day).map(([id, code, label, unit, value, time]): DayObservation => ({
        id: `${id}:${day.day}`,
        sourceId: "demo-lab",
        source: YOUR_DAY_COPY.personal.demoLabSource,
        provenance: "measured",
        codeSystem: "http://loinc.org",
        code,
        label,
        unit,
        day: day.day,
        at: localInstant(day.day, time, day.time_zone).toISOString(),
        value,
        timing: "observation",
        interval_min: 0,
      }));

const SPO2_TIME = "19:30";

/**
 * A synthetic evening SpO2 spot check from a wearable on every recorded day,
 * so the demo shows the oxygen effects (the lungs' sweep and the wavefront
 * from the heart). It comes after the panel's last sample (18:10), so it has
 * its own moment. Ordinary values, 96 to 98 %, in the measure's own code and
 * unit (`MEASURES.oxygenSaturation`).
 */
export const demoWearableObservations = (day: ReplayDay): DayObservation[] => {
  if (day.readings.length === 0) return [];
  const offset = Math.round(
    (Date.parse(`${day.day}T00:00:00Z`) - REFERENCE) / 86_400_000,
  );
  const { code, codeSystem, display, unit } = MEASURES.oxygenSaturation;
  return [
    {
      id: `demo-spo2:${day.day}`,
      sourceId: "demo-wearable",
      source: YOUR_DAY_COPY.personal.demoWearableSource,
      provenance: "measured",
      codeSystem,
      code,
      label: display,
      unit,
      day: day.day,
      at: localInstant(day.day, SPO2_TIME, day.time_zone).toISOString(),
      value: 97 + Math.round(Math.sin(1.3 * offset)),
      timing: "observation",
      interval_min: 0,
    },
  ];
};

/** The demo's labs and wearable spot checks for a day, as a person's imports would arrive. */
export const demoObservations = (day: ReplayDay): DayObservation[] => [
  ...demoLabObservations(day),
  ...demoWearableObservations(day),
];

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
        observations: demoObservations(day),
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
