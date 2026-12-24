/**
 * The health map's shared shape, as ~/Developer/plans/health-map-plan.md gives
 * it (confirmed 24 Dec 2026, with the optional fields of feat/health-map-core
 * b55d7950). The Language model chat owns it in
 * `packages/health-map/`; until that package is on main this copy lets the
 * sources build against it. Replace these with an import from there.
 */

export type LinkKind = "measured" | "research" | "population" | "person";
export type MapView = "daily" | "body" | "genes" | "population";

export type MapCode = Readonly<{ system: string; code: string }>;

export type MapDot = Readonly<{
  id: string;
  label: string;
  views: readonly MapView[];
  codes: readonly MapCode[];
  organ: string | null;
  /** Everyday names for the dot, up to 12. */
  alsoCalled?: readonly string[];
}>;

export type MapSource = Readonly<{ label: string; ref: string }>;

export type MapLink = Readonly<{
  id: string;
  from: string;
  to: string;
  kind: LinkKind;
  suggestedBy: string | null;
  accepted: boolean;
  at: string;
  text: string;
  sources: readonly MapSource[];
  window: Readonly<{ start: string; end: string }> | null;
  confidence: Readonly<{ level: "low" | "medium" | "high"; reason: string }>;
  /** How big the effect is, with its numbers, from the source; null when it gives none. */
  size?: string | null;
  /** What to look at or ask next. */
  next?: NextStep | null;
}>;

export type NextStep = Readonly<{
  text: string;
  sources: readonly MapSource[];
  openQuestion: boolean;
}>;

/** The words a next step may not use, as the map's own check has them. */
const NOT_A_NEXT_STEP =
  /\b(?:treat\w*|diagnos\w*|prescri\w*|doses?|dosage|medication\w*|cure[sd]?|causes?|caused|leads? to|because)\b/i;

export const isPlainNextStep = (next: NextStep): boolean =>
  !NOT_A_NEXT_STEP.test(next.text) && (next.openQuestion || next.sources.length > 0);

/**
 * Code systems. LOINC, SNOMED CT and RxNorm are their FHIR system URIs; rsIDs
 * use HL7's dbSNP system. IHME publishes no URI for its ids, so the two GBD
 * systems are names of our own after the export's `cause_id` and `rei_id`
 * columns (docs/gbd.md): never a web address someone could open.
 */
export const SYSTEM = {
  loinc: "http://loinc.org",
  snomed: "http://snomed.info/sct",
  rxnorm: "http://www.nlm.nih.gov/research/umls/rxnorm",
  rsid: "http://www.ncbi.nlm.nih.gov/projects/SNP",
  gbdCause: "urn:twinllm:ihme-gbd:cause_id",
  gbdRisk: "urn:twinllm:ihme-gbd:rei_id",
} as const;
