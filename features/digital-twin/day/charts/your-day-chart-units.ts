import { formatUcumUnit } from "@/infrastructure/format-measure";
import { type ReplayReading } from "@/packages/query-tools/replay/items";

import { BLOOD_GLUCOSE_LOINCS, SENSOR_GLUCOSE_LOINC } from "../glucose-codes";

type UnitRule = Readonly<{
  canonical: string;
  scale?: number;
  axis?: "count";
  accent?: "warm";
  /** Only for these LOINC codes; any other code keeps its own unit. */
  codes?: ReadonlySet<string>;
}>;

/** Glucose is read in mg/dL here; other markers in g/L (total protein, albumin) keep g/L. */
const GLUCOSE_CODES: ReadonlySet<string> = new Set([
  SENSOR_GLUCOSE_LOINC,
  ...BLOOD_GLUCOSE_LOINCS,
]);

const CHART_UNITS = new Map<string, UnitRule>([
  ["/min", { canonical: "/min" }],
  ["/h", { canonical: "/min", scale: 1 / 60 }],
  ["ms", { canonical: "ms" }],
  ["s", { canonical: "ms", scale: 1000 }],
  ["min", { canonical: "min" }],
  ["h", { canonical: "min", scale: 60 }],
  ["steps", { canonical: "steps", axis: "count" }],
  ["{steps}", { canonical: "steps", axis: "count" }],
  ["{steps}/d", { canonical: "steps/day", axis: "count" }],
  ["mg/dL", { canonical: "mg/dL", accent: "warm" }],
  ["g/L", { canonical: "mg/dL", scale: 100, accent: "warm", codes: GLUCOSE_CODES }],
]);

// UCUM spellings of one unit: matching on them needs no numeric conversion.
const SAME_UNIT = new Map([
  ["ug/L", "ng/mL"],
  ["ng/L", "pg/mL"],
  ["mg/L", "ug/mL"],
]);

export const unitIdentity = (unit: string) => SAME_UNIT.get(unit) ?? unit;

/** `code`: the reading's LOINC code, where it has one; a rule kept to some codes needs it. */
export function chartUnitFor(unit: string, label: string, code: string | null = null) {
  const found = CHART_UNITS.get(unit);
  const rule =
    found?.codes && !(code !== null && found.codes.has(code)) ? undefined : found;
  const canonical = rule?.canonical ?? unit;
  return {
    label: formatUcumUnit(canonical, label) || canonical,
    axis: rule?.axis ?? "continuous",
    accent: rule?.accent ?? "default",
    scale: rule?.scale ?? 1,
  } as const;
}

type Timing = ReplayReading["timing"];
type Presentation = "line" | "points" | "intervals" | "daily-summary" | "nightly-summary";

const PRESENTATION_BY_TIMING = {
  sample: "line",
  observation: "points",
  interval: "intervals",
  day: "daily-summary",
  night: "nightly-summary",
} as const satisfies Record<NonNullable<Timing>, Presentation>;

export function chartPresentation(
  unit: string,
  label: string,
  timing: Timing,
  code: string | null = null,
) {
  return {
    ...chartUnitFor(unit, label, code),
    // A unit alone does not establish that observations can be joined.
    presentation: timing ? PRESENTATION_BY_TIMING[timing] : "points",
  } as const;
}
