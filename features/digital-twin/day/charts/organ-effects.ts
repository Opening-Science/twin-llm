/**
 * Which organ effects a chart asks the Atlas for, worked out from the chart's
 * own mapping, so a biomarker chart added later gets them without new code
 * (docs/replay-data.md, "Organ effects"). The organs are the chart's mapped
 * HRA groups (`organsForChart`: Anchor regions through region-anatomy.ts, and
 * vitals.ts for wearable measures); nothing here assigns a marker an organ.
 *
 * The rules, in order (the review table in docs/replay-data.md):
 * - A chart that already animates (vessel particles; the heartbeat, breathing,
 *   HRV and sleep vitals) asks for nothing more.
 * - Bones and muscles are left out: the effects are about organs.
 * - A marker mapped to the vessels gets the vessel wavefront, from the liver
 *   when it also maps there, else from the heart.
 * - A marker an organ makes or filters (`ORGAN_WORK`) gets the sweep on that
 *   organ, if the organ is one it maps to.
 * - Any other marker with a published range position gets the gauge.
 * - Every lab result with an organ also ripples once, at its sample time.
 * - SpO₂ (a wearable vital) sweeps the lungs and sends a wavefront from the heart.
 */
import { placeValue, rangeChoice } from "@/packages/biomarkers/range-choice";
import { type ReferenceInterval } from "@/packages/biomarkers/anchor-layer";
import { type PopulationContext } from "@/packages/biomarkers/population";
import { formatNumber } from "@/infrastructure/format-measure";
import { MEASURES } from "@/packages/personal-data/wearable-measure-codes";
import { localDayBounds } from "@/packages/query-tools/replay/local-time";

import { type ReplayOrganCue } from "../../replay/replay-organ-cues";
import { YOUR_DAY_COPY } from "../../twin-page-copy";
import { isBoneGroup, organsForChart, yourDayOrgan } from "../your-day-organs";
import { type YourDayChartData, type YourDayChartDefinition } from "./your-day-charts";
import { type DayObservation } from "./your-day-observations";

const COPY = YOUR_DAY_COPY.organEffects;

/** One colour per effect, never per value: the twin has no warning colours. */
export const ORGAN_EFFECT_COLOR = {
  ripple: "#E6D6FF",
  gauge: "#F2D49B",
  sweep: "#BCD5FF",
  wave: "#F5CF85",
} as const;

/** The vessels' HRA group; on Your Day's atlas, BodyParts3D's vessels carry it. */
export const VESSEL_GROUP = "bloodvasculature";

/**
 * What an organ does with a marker, for the sweep, keyed by LOINC so any chart
 * of that code gets it. The organ must also be one the marker maps to.
 * Sodium and potassium (`wholeBody`): the mapping keeps `electrolyte_balance`
 * unlit as a whole-body state, so the kidneys are shown filtering them, not as
 * where they are, and their caption says so (`COPY.sweepRole`).
 */
export const ORGAN_WORK: Readonly<
  Record<
    string,
    Readonly<{ groups: readonly string[]; verb: string; wholeBody?: boolean }>
  >
> = {
  "2885-2": { groups: ["liver"], verb: "making" }, // Total protein (BM-125)
  "13967-5": { groups: ["liver"], verb: "making" }, // SHBG (BM-346)
  "2951-2": { groups: ["kidney"], verb: "filtering", wholeBody: true }, // Sodium (BM-286)
  "2823-3": { groups: ["kidney"], verb: "filtering", wholeBody: true }, // Potassium (BM-177)
};

/** Vessel markers carried back to the liver rather than from it: HDL (BM-140). */
export const RETURNS_TO_LIVER: ReadonlySet<string> = new Set(["2085-9"]);

/** How long, in replay time, a sample's ripple cue lasts; the ring itself plays once. */
export const RIPPLE_WINDOW_MS = 30 * 60_000;

/** How long, in replay time, a result's gauge, sweep or wavefront shows before it is removed. */
export const SHOW_MS = 60 * 60_000;

/**
 * The same over a range, whose clock runs a day in well under a minute: three
 * hours, so an effect stays on screen long enough to be seen.
 */
export const RANGE_SHOW_MS = 3 * SHOW_MS;

type MainEffect = "gauge" | "sweep" | "wave";
export type OrganEffectPlan = Readonly<{
  /** The chart's mapped organs, bones and muscles left out. */
  groups: readonly string[];
  main: MainEffect | null;
  /** Sweep only: the organs at work. */
  workGroups?: readonly string[];
  ripple: boolean;
  oxygen: boolean;
}>;

type PlanChart = Pick<
  YourDayChartDefinition,
  "id" | "selector" | "measure" | "marker" | "observations" | "particleSource"
>;

/** The effects a chart can ask for, or null when it asks for none. */
export function organEffectPlan(chart: PlanChart): OrganEffectPlan | null {
  if (chart.particleSource || chart.selector) return null;
  const oxygen = chart.measure === MEASURES.oxygenSaturation;
  // Wearable vitals with a measure already animate (heartbeat, breathing, HRV, sleep).
  if (chart.measure && !oxygen) return null;
  const groups = organsForChart(chart).filter((group) => !isBoneGroup(group));
  if (groups.length === 0) return null;
  if (oxygen) return { groups, main: "sweep", workGroups: groups, ripple: false, oxygen };
  const code = chart.observations?.[0]?.code ?? chart.marker?.loincCode;
  const work = code ? ORGAN_WORK[code] : undefined;
  const workGroups = work?.groups.filter((group) => groups.includes(group));
  const main: MainEffect = groups.includes(VESSEL_GROUP)
    ? "wave"
    : workGroups?.length
      ? "sweep"
      : "gauge";
  return {
    groups,
    main,
    ...(main === "sweep" && { workGroups }),
    ripple: true,
    oxygen,
  };
}

const LOW_AT = 0.3;
const HIGH_AT = 0.7;

/** The reading's height on the gauge: the limits sit at 30 % and 70 % of the organ. */
export function gaugeLevel(value: number, interval: ReferenceInterval) {
  const { low, high } = interval;
  const clamp = (x: number) => Math.min(0.97, Math.max(0.03, x));
  if (low !== null && high !== null && high > low) {
    if (value <= low)
      return { level: clamp((LOW_AT * value) / low), low: LOW_AT, high: HIGH_AT };
    if (value <= high)
      return {
        level: LOW_AT + ((HIGH_AT - LOW_AT) * (value - low)) / (high - low),
        low: LOW_AT,
        high: HIGH_AT,
      };
    return {
      level: clamp(HIGH_AT + (0.27 * (value - high)) / (high - low)),
      low: LOW_AT,
      high: HIGH_AT,
    };
  }
  if (high !== null && high > 0)
    return { level: clamp((HIGH_AT * value) / high), high: HIGH_AT };
  if (low !== null && low > 0)
    return { level: clamp((LOW_AT * value) / low), low: LOW_AT };
  return null;
}

/** Where a reading sits against the marker's one published range for this person, if it has one. */
function placed(chart: PlanChart, row: DayObservation, population: PopulationContext) {
  const marker = chart.marker;
  if (!marker || marker.blocked) return null;
  const choice = rangeChoice(marker.id, population);
  if (choice.kind !== "range") return null;
  const placement = placeValue(row.value, row.unit, choice.interval);
  if (placement.kind !== "position") return null;
  const gauge = gaugeLevel(row.value, choice.interval);
  return gauge ? { position: placement.position, ...gauge } : null;
}

const WAVE_INTENSITY = { below: 0.45, within: 0.7, above: 1 } as const;
/** Organ names for the caption, where a group key is not how a person names the organ. */
const ORGAN_NAMES: Readonly<Record<string, string>> = {
  smallintestine: "intestines",
  largeintestine: "intestines",
  colon: "intestines",
  kidney: "kidneys",
  lung: "lungs",
  [VESSEL_GROUP]: "blood vessels",
};
const organName = (group: string) =>
  ORGAN_NAMES[group] ?? yourDayOrgan(group).label.toLowerCase();
const valueText = (row: DayObservation) =>
  `${formatNumber(row.value, Number.isInteger(row.value) ? 0 : 1)} ${row.unit}`;

export type OrganCueContext = Readonly<{
  /**
   * Over a range: each result shows for `RANGE_SHOW_MS`, and one from late the
   * day before shows for the rest of that time.
   */
  carry?: boolean;
  /** What the published ranges may depend on; without it, sex- or age-specific ranges give no position. */
  population?: PopulationContext;
}>;

/** A result's gauge, sweep or wavefront over its span (`chartOrganCues` sets it). */
function heldCues(
  chart: PlanChart,
  plan: OrganEffectPlan,
  row: DayObservation,
  label: string,
  span: Readonly<{ startMs: number; endMs: number }>,
  population: PopulationContext,
): ReplayOrganCue[] {
  if (plan.oxygen) {
    const intensity = Math.min(1, Math.max(0, row.value / 100));
    return [
      {
        ...span,
        effect: "sweep",
        groups: plan.workGroups ?? plan.groups,
        color: ORGAN_EFFECT_COLOR.sweep,
        intensity,
        label: COPY.oxygenSweep(valueText(row)),
      },
      {
        ...span,
        effect: "wave",
        groups: [VESSEL_GROUP],
        from: "heart",
        direction: "out",
        color: ORGAN_EFFECT_COLOR.wave,
        intensity,
        label: COPY.oxygenWave(valueText(row)),
      },
    ];
  }
  const place = placed(chart, row, population);
  if (plan.main === "wave") {
    const back = RETURNS_TO_LIVER.has(row.code ?? "");
    const from = plan.groups.includes("liver") ? "liver" : "heart";
    return [
      {
        ...span,
        effect: "wave",
        groups: [VESSEL_GROUP],
        from,
        direction: back && from === "liver" ? "in" : "out",
        color: ORGAN_EFFECT_COLOR.wave,
        intensity: place ? WAVE_INTENSITY[place.position] : 0.6,
        label: (back && from === "liver" ? COPY.waveIn : COPY.waveOut)(
          label,
          organName(from),
        ),
      },
    ];
  }
  if (plan.main === "sweep") {
    const groups = plan.workGroups ?? plan.groups;
    const work = ORGAN_WORK[row.code ?? ""];
    const verb = work?.verb ?? "processing";
    return [
      {
        ...span,
        effect: "sweep",
        groups,
        color: ORGAN_EFFECT_COLOR.sweep,
        intensity: 0.8,
        label: (work?.wholeBody ? COPY.sweepRole : COPY.sweep)(
          organName(groups[0]!),
          verb,
          label.toLowerCase(),
        ),
      },
    ];
  }
  if (plan.main === "gauge" && place) {
    return [
      {
        ...span,
        effect: "gauge",
        groups: plan.groups,
        color: ORGAN_EFFECT_COLOR.gauge,
        intensity: 1,
        level: place.level,
        ...(place.low !== undefined && { low: place.low }),
        ...(place.high !== undefined && { high: place.high }),
        label: COPY.gauge(
          label,
          valueText(row),
          COPY.position[place.position],
          organName(plan.groups[0]!),
        ),
      },
    ];
  }
  return [];
}

/**
 * A chart's organ cues for one replay day: a ripple at each sample's time, and
 * its main effect for an hour of replay time after each result (`SHOW_MS`;
 * three hours over a range, `RANGE_SHOW_MS`), cut short by the chart's next result or the day's end. Effects do not
 * persist: a lab is a reading at one moment. A chart without a plan, or a day
 * without its results, gives none.
 */
export function chartOrganCues(
  chart: PlanChart & Partial<Pick<YourDayChartDefinition, "label">>,
  { day }: Pick<YourDayChartData, "day">,
  { carry = false, population = {} }: OrganCueContext = {},
): readonly ReplayOrganCue[] {
  const plan = organEffectPlan(chart);
  if (!plan) return [];
  const { start, end } = localDayBounds(day.day, day.time_zone);
  const dayStart = start.getTime();
  const dayEnd = end.getTime();
  const showMs = carry ? RANGE_SHOW_MS : SHOW_MS;
  const rows = (chart.observations ?? [])
    .filter(
      (row) =>
        Number.isFinite(row.value) &&
        Number.isFinite(Date.parse(row.at)) &&
        (row.day === day.day || (carry && row.day < day.day)),
    )
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const today = rows.filter((row) => row.day === day.day);
  // Over a range, a result from late the day before still has the rest of its time.
  const before = rows
    .filter((row) => row.day < day.day && Date.parse(row.at) + showMs > dayStart)
    .at(-1);
  const label = chart.label ?? today[0]?.label ?? "";
  const cues: ReplayOrganCue[] = [];
  const shown = [...(before ? [before] : []), ...today];
  shown.forEach((row, index) => {
    const at = Date.parse(row.at);
    const startMs = Math.max(dayStart, at);
    const next = shown[index + 1];
    const endMs = Math.min(dayEnd, at + showMs, next ? Date.parse(next.at) : dayEnd);
    if (startMs < endMs)
      cues.push(...heldCues(chart, plan, row, label, { startMs, endMs }, population));
  });
  if (plan.ripple) {
    for (const row of today) {
      const startMs = Date.parse(row.at);
      const endMs = Math.min(dayEnd, startMs + RIPPLE_WINDOW_MS);
      if (startMs < dayStart || startMs >= endMs) continue;
      cues.push({
        startMs,
        endMs,
        at: startMs,
        effect: "ripple",
        groups: plan.groups,
        color: ORGAN_EFFECT_COLOR.ripple,
        intensity: 1,
        // The chart's name: the caption joins the charts sampled together.
        label,
      });
    }
  }
  return cues;
}
