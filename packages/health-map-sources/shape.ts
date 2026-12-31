/**
 * The health map's shape comes from `packages/health-map/shape.ts`. This file
 * adds only what the sources need on top: the code systems they write and a
 * check on a whole next step.
 */
import {
  isPlainNextStep as isPlainNextStepText,
  type NextStep,
} from "@/packages/health-map/shape";

export type {
  LinkKind,
  MapDot,
  MapLink,
  MapSource,
  MapView,
  NextStep,
} from "@/packages/health-map/shape";

export type MapCode = Readonly<{ system: string; code: string }>;

/** A next step uses none of the forbidden words, and has a source or is an open question. */
export const isPlainNextStep = (next: NextStep): boolean =>
  isPlainNextStepText(next.text) && (next.openQuestion || next.sources.length > 0);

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
