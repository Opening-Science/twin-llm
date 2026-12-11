import { type ParticleOrigin } from "@/packages/anatomy/particle-origins";

import {
  type YourDayChartDefinition,
  type YourDayChartId,
} from "../charts/your-day-charts";
import {
  PARTICLE_KINDS,
  type ParticleKind,
  type ParticleStyle,
} from "../charts/your-day-particle-sources";
import {
  glucoseParticleDensity,
  vitalReadingAt,
  type VitalSeries,
} from "./your-day-vitals";

export type ParticleSourceChart = YourDayChartDefinition &
  Required<Pick<YourDayChartDefinition, "particleSource">>;
export type ParticleSourceOptions = Readonly<
  Record<ParticleKind, readonly ParticleSourceChart[]>
>;
export type ParticleSelection = Readonly<Partial<Record<ParticleKind, YourDayChartId>>>;
export type ReplayParticleModel = ParticleStyle &
  Readonly<{
    kind: ParticleKind;
    density: number;
    origin?: ParticleOrigin;
    glow?: boolean;
    speed?: number;
  }>;

export function particleSourceOptions(charts: readonly YourDayChartDefinition[]) {
  const options: Record<ParticleKind, ParticleSourceChart[]> = {
    glucose: [],
    ldl: [],
    crp: [],
  };
  for (const chart of charts) {
    if (chart.particleSource) {
      options[chart.particleSource.kind].push({
        ...chart,
        particleSource: chart.particleSource,
      });
    }
  }
  return options;
}

export function selectedParticleSource(
  kind: ParticleKind,
  options: readonly ParticleSourceChart[],
  selection: ParticleSelection,
) {
  const id = selection[kind];
  if (id !== undefined) return options.find((chart) => chart.id === id);
  if (kind === "glucose") {
    const sensor = options.find(
      ({ particleSource }) =>
        particleSource.kind === "glucose" && particleSource.specimen === "sensor",
    );
    if (sensor) return sensor;
  }
  return options[0];
}

export function retainParticleSources(
  selection: ParticleSelection,
  previous: ParticleSourceOptions,
): ParticleSelection {
  const retained = { ...selection };
  for (const kind of PARTICLE_KINDS) {
    const source = selectedParticleSource(kind, previous[kind], selection);
    if (source) retained[kind] = source.id;
  }
  return retained;
}

/**
 * A lab's results for the day's particles. Over a range (`carry`), results
 * from earlier days count too, so the last result holds until the next one.
 */
export function labParticleReadings(
  chart: ParticleSourceChart,
  day: string,
  carry = false,
) {
  return (chart.observations ?? [])
    .flatMap(({ day: rowDay, at, value }) =>
      (carry ? rowDay <= day : rowDay === day) &&
      Number.isFinite(Date.parse(at)) &&
      Number.isFinite(value) &&
      value >= 0
        ? [{ at, value }]
        : [],
    )
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export function replayParticleReading(
  chart: ParticleSourceChart,
  vitalSeries: VitalSeries | undefined,
  labReadings: ReturnType<typeof labParticleReadings>,
  cursorMs: number,
) {
  const { particleSource: source } = chart;
  if (source.kind === "glucose") {
    const state = vitalReadingAt(vitalSeries, cursorMs);
    const value = state.state === "available" ? state.reading.value : null;
    return { density: glucoseParticleDensity(value), lab: undefined };
  }
  const lab = labReadings.findLast(({ at }) => Date.parse(at) <= cursorMs);
  const density = lab
    ? Math.min(1, (lab.value * source.scaleToDisplayUnit) / source.fullDensity)
    : 0;
  return { density, lab };
}
