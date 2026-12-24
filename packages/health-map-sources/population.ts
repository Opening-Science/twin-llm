/**
 * The Population view: GBD risks and the causes GBD models them for, as dots
 * and links that hold no number. The estimates come from the existing
 * `gbd_estimate` tool through the dots' codes. A link is drawn only when both
 * of its ids are in the person's imported GBD data, and only in this view:
 * population figures are about groups and never sit on a personal link.
 * Pure: the caller passes what the local store holds.
 */
import { GBD_LOCAL_ATTRIBUTION, GBD_LOCAL_RELEASE } from "@/packages/gbd-local/constants";

import { GBD_MAPPING_SOURCE, GBD_MATCHES, type GbdTarget } from "./gbd-match";
import { SYSTEM, type MapCode, type MapDot, type MapLink } from "./shape";

/** What the local GBD store holds: the ids in the imported rows and the import's day. */
export type GbdImported = Readonly<{
  causeIds: readonly number[];
  riskIds: readonly number[];
  /** YYYY-MM-DD of the latest import, or null when nothing is imported. */
  importedOn: string | null;
}>;

export type PopulationView =
  | Readonly<{ kind: "view"; dots: readonly MapDot[]; links: readonly MapLink[] }>
  | Readonly<{ kind: "empty"; message: string }>;

export const POPULATION_EMPTY_MESSAGE =
  "No population estimates yet. Download them from IHME's GBD Results Tool and import them on Customize · Data; the steps are in docs/gbd.md.";

export const POPULATION_NO_MATCH_MESSAGE =
  "The imported population estimates hold none of the risks and causes this view links. Import a risk factor query that includes them; the steps are in docs/gbd.md.";

type PopulationDot = Readonly<{
  id: string;
  label: string;
  gbd: GbdTarget;
  organ: string | null;
}>;

const risk = (id: number, name: string): GbdTarget => ({ kind: "risk", id, name });
const cause = (id: number, name: string): GbdTarget => ({ kind: "cause", id, name });

const DOTS: readonly PopulationDot[] = [
  {
    id: "gbd-risk-107",
    label: "High blood pressure",
    gbd: risk(107, "High systolic blood pressure"),
    organ: "bloodvasculature",
  },
  {
    id: "gbd-risk-105",
    label: "High blood glucose",
    gbd: risk(105, "High fasting plasma glucose"),
    organ: "pancreas",
  },
  {
    id: "gbd-risk-367",
    label: "High LDL cholesterol",
    gbd: risk(367, "High LDL cholesterol"),
    organ: "bloodvasculature",
  },
  {
    id: "gbd-cause-493",
    label: "Ischaemic heart disease",
    gbd: cause(493, "Ischaemic heart disease"),
    organ: "heart",
  },
  { id: "gbd-cause-494", label: "Stroke", gbd: cause(494, "Stroke"), organ: "brain" },
  {
    id: "gbd-cause-589",
    label: "Chronic kidney disease",
    gbd: cause(589, "Chronic kidney disease"),
    organ: "kidney",
  },
  {
    id: "gbd-cause-976",
    label: "Type 2 diabetes",
    gbd: cause(976, "Type 2 diabetes"),
    organ: "pancreas",
  },
];

const ESTIMATE =
  "A population estimate, shown with its uncertainty range. It never states your own risk.";

/**
 * Risk → cause pairs GBD models (gbd-mapping's `affected_causes`). Glucose and
 * type 2 diabetes is worded apart: high glucose is how diabetes is defined, so
 * it is not an ordinary risk.
 */
const PAIRS: readonly Readonly<{
  risk: number;
  cause: number;
  text: string;
  reason: string;
}>[] = [
  {
    risk: 107,
    cause: 493,
    text: `High blood pressure and ischaemic heart disease. ${ESTIMATE}`,
    reason: "GBD models high blood pressure as a risk for ischaemic heart disease.",
  },
  {
    risk: 107,
    cause: 494,
    text: `High blood pressure and stroke. ${ESTIMATE}`,
    reason: "GBD models high blood pressure as a risk for stroke.",
  },
  {
    risk: 107,
    cause: 589,
    text: `High blood pressure and chronic kidney disease. ${ESTIMATE}`,
    reason: "GBD models high blood pressure as a risk for chronic kidney disease.",
  },
  {
    risk: 105,
    cause: 976,
    text: "High blood glucose and type 2 diabetes. Diabetes is diagnosed by high glucose, so this is not a separate risk: the estimate shows how much of the disease's burden GBD puts on glucose itself. It never states your own risk.",
    reason:
      "GBD links them because glucose defines the disease, not because one leads to the other.",
  },
  {
    risk: 105,
    cause: 589,
    text: `High blood glucose and chronic kidney disease. ${ESTIMATE}`,
    reason: "GBD models high fasting glucose as a risk for chronic kidney disease.",
  },
  {
    risk: 367,
    cause: 493,
    text: `High LDL cholesterol and ischaemic heart disease. ${ESTIMATE}`,
    reason: "GBD models high LDL cholesterol as a risk for ischaemic heart disease.",
  },
];

const gbdCode = (target: GbdTarget): MapCode => ({
  system: target.kind === "cause" ? SYSTEM.gbdCause : SYSTEM.gbdRisk,
  code: String(target.id),
});

/** The GBD code first, then every code we hold that matches it. */
const codesOf = (target: GbdTarget): readonly MapCode[] => [
  gbdCode(target),
  ...GBD_MATCHES.filter((row) => row.gbd.kind === target.kind && row.gbd.id === target.id)
    .flatMap((row) => row.codes)
    .map(({ system, code }) => ({ system, code })),
];

const dotId = (target: GbdTarget): string => `gbd-${target.kind}-${target.id}`;

export const populationView = (imported: GbdImported): PopulationView => {
  if (imported.importedOn === null)
    return { kind: "empty", message: POPULATION_EMPTY_MESSAGE };
  const causes = new Set(imported.causeIds);
  const risks = new Set(imported.riskIds);
  const kept = PAIRS.filter((pair) => risks.has(pair.risk) && causes.has(pair.cause));
  if (kept.length === 0) return { kind: "empty", message: POPULATION_NO_MATCH_MESSAGE };

  const links: MapLink[] = kept.map((pair) => ({
    id: `population-${pair.risk}-${pair.cause}`,
    from: dotId(risk(pair.risk, "")),
    to: dotId(cause(pair.cause, "")),
    kind: "population",
    suggestedBy: null,
    accepted: true,
    at: imported.importedOn as string,
    text: pair.text,
    sources: [
      { label: GBD_LOCAL_ATTRIBUTION, ref: "https://vizhub.healthdata.org/gbd-results/" },
      {
        label: `Global Burden of Disease Study ${GBD_LOCAL_RELEASE}, IHME`,
        ref: "https://www.healthdata.org/research-analysis/gbd",
      },
      GBD_MAPPING_SOURCE,
    ],
    window: null,
    confidence: { level: "high", reason: pair.reason },
  }));

  const used = new Set(links.flatMap((link) => [link.from, link.to]));
  const dots: MapDot[] = DOTS.filter((dot) => used.has(dot.id)).map((dot) => ({
    id: dot.id,
    label: dot.label,
    views: ["population"],
    codes: codesOf(dot.gbd),
    organ: dot.organ,
  }));
  return { kind: "view", dots, links };
};

/**
 * What a screen says when the person's code is only part of the GBD group, so
 * the estimate is read as covering the wider group. Null for a "same" match.
 */
export const populationCoverageNote = (code: MapCode): string | null => {
  const row = GBD_MATCHES.find((entry) =>
    entry.codes.some((c) => c.system === code.system && c.code === code.code),
  );
  if (row === undefined || row.match === "same") return null;
  const display = row.codes.find((c) => c.code === code.code)?.display ?? code.code;
  return `The estimate covers all of ${row.gbd.name.toLowerCase()}, not only ${display.toLowerCase()}.`;
};
