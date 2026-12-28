import { CATEGORY_TOKEN } from "@/infrastructure/charts/category-token";
import { type ParticleOrigin } from "@/packages/anatomy/particle-origins";
import { LOINC_SYSTEM } from "@/packages/query-tools/imported-ports";
import { ANALYTE_CODES, findConversion } from "@/packages/query-tools/unit-conversions";

import { type TwinToken } from "../../twin-palette";
import { BLOOD_GLUCOSE_LOINCS, SENSOR_GLUCOSE_LOINC } from "../glucose-codes";
import { type DayObservation } from "./your-day-observations";

export const PARTICLE_KINDS = ["glucose", "ldl", "crp"] as const;
export type ParticleKind = (typeof PARTICLE_KINDS)[number];
export type ParticleStyle = Readonly<{
  color: TwinToken;
  shape: "authored" | "diamond" | "pentagonal-cluster";
}>;

type Preset<K extends ParticleKind = ParticleKind> = Readonly<{
  kind: K;
  label: string;
  style: ParticleStyle;
  /**
   * The organ the particles leave from, outwards along the vessel paths.
   * Without one they follow the authored flow.
   */
  origin?: ParticleOrigin;
  /** Light up the origin organ in the particles' colour while they flow. */
  glow?: boolean;
  /**
   * How fast particles leave the origin, as a multiple of the authored flow's
   * speed; 1 when unset. Faster particles also leave more often.
   */
  speed?: number;
}>;

export type ParticleChartSource =
  | (Preset<"glucose"> & Readonly<{ specimen: "blood" | "sensor" }>)
  | (Preset<"ldl" | "crp"> &
      Readonly<{ scaleToDisplayUnit: number; fullDensity: number }>);

export const glucoseParticleSource = (
  specimen: "blood" | "sensor",
): Extract<ParticleChartSource, { kind: "glucose" }> => ({
  kind: "glucose",
  label: "Glucose",
  specimen,
  style: { color: "chart-2", shape: "authored" },
});

const LAB_PRESETS = {
  ldl: {
    kind: "ldl",
    label: "LDL",
    // A lab vital in the chart kit's colours; glucose (chart-2) and CRP
    // (chart-4) keep their own, so the three stay apart on the body.
    style: { color: CATEGORY_TOKEN.vitals, shape: "diamond" },
    // The liver releases LDL's precursor (VLDL) and clears LDL, as in #1060.
    origin: "liver",
    glow: true,
    speed: 1.2,
    fullDensity: 300, // mg/dL
  },
  crp: {
    kind: "crp",
    label: "CRP",
    style: { color: "chart-4", shape: "pentagonal-cluster" },
    origin: "liver",
    glow: true,
    speed: 1.2,
    fullDensity: 30, // mg/L
  },
} as const;

const LDL_CODES = ANALYTE_CODES.ldl_cholesterol;
const LDL_MMOL_TO_MG_PER_DL = findConversion("ldl_cholesterol", "mmol/L", "mg/dL");
const CRP_CODES = ["1988-5", "30522-7"];
const LDL_NAMES = ["ldl", "ldl-c", "ldl cholesterol", "ldl-cholesterin"];
const CRP_NAMES = [
  "crp",
  "c-reactive protein",
  "hs-crp",
  "hscrp",
  "high-sensitivity crp",
];
const MASS_TO_MG_PER_L = new Map([
  ["mg/L", 1],
  ["ug/mL", 1],
  ["mg/dL", 10],
  ["g/L", 1000],
]);

export function observationParticleSource({
  code,
  codeSystem,
  label,
  timing,
  unit,
}: DayObservation): ParticleChartSource | undefined {
  if (timing !== "observation") return undefined;
  if (code !== null && codeSystem !== LOINC_SYSTEM) return undefined;
  if (
    code !== null &&
    (code === SENSOR_GLUCOSE_LOINC || BLOOD_GLUCOSE_LOINCS.includes(code))
  ) {
    return unit === "mg/dL" || unit === "g/L"
      ? glucoseParticleSource(code === SENSOR_GLUCOSE_LOINC ? "sensor" : "blood")
      : undefined;
  }
  const name = label.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
  const isLdl = code === null ? LDL_NAMES.includes(name) : LDL_CODES?.includes(code);
  const isCrp = code === null ? CRP_NAMES.includes(name) : CRP_CODES.includes(code);
  const massScale = MASS_TO_MG_PER_L.get(unit);
  if (isLdl && unit === "mmol/L" && LDL_MMOL_TO_MG_PER_DL) {
    return { ...LAB_PRESETS.ldl, scaleToDisplayUnit: LDL_MMOL_TO_MG_PER_DL.convert(1) };
  }
  if (massScale === undefined) return undefined;
  if (isLdl) return { ...LAB_PRESETS.ldl, scaleToDisplayUnit: massScale / 10 };
  if (isCrp) return { ...LAB_PRESETS.crp, scaleToDisplayUnit: massScale };
  return undefined;
}
