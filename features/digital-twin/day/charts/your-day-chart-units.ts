import { formatUcumUnit } from "@/infrastructure/format-measure";
import { type ReplayReading } from "@/packages/query-tools/replay/items";

import { listBiomarkers } from "@/packages/biomarkers/catalogue";

type UnitRule = Readonly<{
  canonical: string;
  scale?: number;
  axis?: "count";
  accent?: "warm";
  /** Not for these LOINC codes: they keep their own unit. */
  except?: () => ReadonlySet<string>;
}>;

let gramsPerLitre: ReadonlySet<string> | undefined;
/**
 * The markers the Anchor catalogue itself gives in g/L (total protein and the
 * immunoglobulins): their g/L is how labs report them, so it is kept. Any
 * other g/L (glucose, LDL, triglycerides, a reading without a code) is shown
 * in mg/dL, as before.
 */
const catalogueGramsPerLitre = () =>
  (gramsPerLitre ??= new Set(
    listBiomarkers()
      .filter((marker) => marker.unitUcum === "g/L" && !marker.blocked)
      .map((marker) => marker.loincCode),
  ));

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
  [
    "g/L",
    { canonical: "mg/dL", scale: 100, accent: "warm", except: catalogueGramsPerLitre },
  ],
]);

// UCUM spellings of one unit: matching on them needs no numeric conversion.
const SAME_UNIT = new Map([
  ["ug/L", "ng/mL"],
  ["ng/L", "pg/mL"],
  ["mg/L", "ug/mL"],
]);

export const unitIdentity = (unit: string) => SAME_UNIT.get(unit) ?? unit;

/** `code`: the reading's LOINC code, where it has one; a rule's exceptions (`except`) go by it. */
export function chartUnitFor(unit: string, label: string, code: string | null = null) {
  const found = CHART_UNITS.get(unit);
  const rule = code !== null && found?.except?.().has(code) ? undefined : found;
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
