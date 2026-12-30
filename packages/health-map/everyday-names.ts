import type { MapDot } from "./shape";

/**
 * Everyday names for coded dots, so "recovery", "pulse" or "sugar" find the
 * right measure on any person's map. Keyed by code system and code. A dot's
 * own `alsoCalled` adds names for things without a code, like an event the
 * person logged.
 */

const LOINC = "http://loinc.org";
const SNOMED = "http://snomed.info/sct";

const NAMES: Readonly<Record<string, readonly string[]>> = {
  [`${LOINC}|80404-7`]: ["recovery", "HRV", "stress", "stressed", "readiness"],
  [`${LOINC}|93832-4`]: [
    "sleep",
    "sleeping",
    "slept",
    "tired",
    "night",
    "nights",
    "bedtime",
  ],
  [`${LOINC}|40443-4`]: ["pulse", "heart rate", "resting pulse"],
  [`${LOINC}|55423-8`]: ["steps", "walking", "walk", "active", "activity"],
  [`${LOINC}|1558-6`]: ["sugar", "blood sugar", "glucose", "fasting"],
  [`${LOINC}|2160-0`]: ["kidney function", "kidney test", "kidney numbers"],
  [`${LOINC}|8480-6`]: ["blood pressure", "hypertension"],
  [`${LOINC}|13457-7`]: ["cholesterol", "bad cholesterol", "LDL"],
  [`${SNOMED}|64033007`]: ["kidney", "renal"],
  [`${SNOMED}|80891009`]: ["heart", "cardiac", "cardio"],
  [`${SNOMED}|10200004`]: ["liver", "hepatic"],
};

/** Every name a dot goes by: its label, its own other names, and its codes' names. */
export const namesFor = (dot: MapDot): readonly string[] => [
  dot.label,
  ...(dot.alsoCalled ?? []),
  ...dot.codes.flatMap((code) => NAMES[`${code.system}|${code.code}`] ?? []),
];
