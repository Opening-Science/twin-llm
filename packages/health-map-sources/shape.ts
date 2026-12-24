/**
 * The health map's shared shape, as ~/Developer/plans/health-map-plan.md gives
 * it (confirmed 24 Dec 2026). The Language model chat owns it in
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
}>;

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
