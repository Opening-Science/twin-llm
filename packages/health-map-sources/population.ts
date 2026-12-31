/**
 * The Population view: GBD risks and the causes GBD models them for. Dots hold
 * no number. A link is drawn only when the imported data has its figure for the
 * place, year, sex and age the person chose: a link without one would say
 * nothing. The size leads with GBD's share of the disease's healthy years lost
 * that it puts down to the risk, when the store holds the disease's total for
 * the same group, then the rate; with no total it gives the rate alone and
 * estimates nothing. The attribution line travels in the sources. Links sit in
 * this view only: population figures are about groups and never sit on a
 * personal link. Pure: population-store.ts passes what the local store holds.
 */
import type { TwinFocusOrgan } from "@/packages/anatomy/twin-focus";
import { GBD_LOCAL_ATTRIBUTION, GBD_LOCAL_RELEASE } from "@/packages/gbd-local/constants";

import { GBD_MAPPING_SOURCE, GBD_MATCHES, type GbdTarget } from "./gbd-match";
import { SYSTEM, type MapCode, type MapDot, type MapLink, type NextStep } from "./shape";

/** The group a figure is about, in words: `place` is a short label. */
export type PopulationSelection = Readonly<{
  place: string;
  year: number;
  sex: string;
  age: string;
}>;

/** One imported estimate: healthy years lost (DALYs) per 100,000, with GBD's range. */
export type PopulationFigure = Readonly<{
  val: number;
  lower: number | null;
  upper: number | null;
}>;

/** A risk's figure for one cause, and the cause's own total for the same group if imported. */
export type PairFigure = Readonly<{
  attributed: PopulationFigure;
  total: PopulationFigure | null;
}>;

/** What the local GBD store holds for the view. */
export type GbdImported = Readonly<{
  causeIds: readonly number[];
  riskIds: readonly number[];
  /** YYYY-MM-DD of the latest import, or null when nothing is imported. */
  importedOn: string | null;
  /** The chosen group, or null before one is chosen. */
  selection?: PopulationSelection | null;
  /** Figures for the chosen group, keyed `${riskId}-${causeId}`. */
  figures?: ReadonlyMap<string, PairFigure>;
}>;

export const figureKey = (riskId: number, causeId: number): string =>
  `${riskId}-${causeId}`;

export type PopulationView =
  | Readonly<{
      kind: "view";
      dots: readonly MapDot[];
      links: readonly MapLink[];
      /** Offered once for the whole view, not repeated on every link. */
      next: NextStep;
    }>
  | Readonly<{ kind: "empty"; message: string }>;

export const POPULATION_EMPTY_MESSAGE =
  "No population estimates yet. Download them from IHME's GBD Results Tool and import them on Customize · Data; the steps are in docs/gbd.md.";

export const POPULATION_NO_MATCH_MESSAGE =
  "The imported population estimates hold none of the risks and causes this view links. Import a risk factor query that includes them; the steps are in docs/gbd.md.";

export const POPULATION_CHOOSE_MESSAGE =
  "Choose a place, year, sex and age to see the population links.";

export const populationNoFigureMessage = (selection: PopulationSelection): string =>
  `No imported figure links these risks and causes for ${groupOf(selection)}. Import a risk factor query for that group; the steps are in docs/gbd.md.`;

const GBD_RESULTS_TOOL = "https://vizhub.healthdata.org/gbd-results/";

export const POPULATION_NEXT: NextStep = {
  text: "Compare the same figures for another place, age band or sex, or see how they have moved since 1990.",
  sources: [{ label: "IHME GBD Results Tool", ref: GBD_RESULTS_TOOL }],
  openQuestion: false,
};

type PopulationDot = Readonly<{
  id: string;
  label: string;
  /** Lower case, for use inside a sentence. */
  inSentence: string;
  gbd: GbdTarget;
  organ: TwinFocusOrgan | null;
  alsoCalled: readonly string[];
}>;

const risk = (id: number, name: string): GbdTarget => ({ kind: "risk", id, name });
const cause = (id: number, name: string): GbdTarget => ({ kind: "cause", id, name });

const DOTS: readonly PopulationDot[] = [
  {
    id: "gbd-risk-107",
    label: "High blood pressure",
    inSentence: "high blood pressure",
    gbd: risk(107, "High systolic blood pressure"),
    organ: "bloodvasculature",
    alsoCalled: ["high blood pressure", "hypertension", "blood pressure"],
  },
  {
    id: "gbd-risk-105",
    label: "High blood glucose",
    inSentence: "high blood glucose",
    gbd: risk(105, "High fasting plasma glucose"),
    organ: "pancreas",
    alsoCalled: ["high blood sugar", "high glucose", "fasting glucose"],
  },
  {
    id: "gbd-risk-367",
    label: "High LDL cholesterol",
    inSentence: "high LDL cholesterol",
    gbd: risk(367, "High LDL cholesterol"),
    organ: "bloodvasculature",
    alsoCalled: ["LDL", "bad cholesterol", "cholesterol"],
  },
  {
    id: "gbd-cause-493",
    label: "Ischaemic heart disease",
    inSentence: "ischaemic heart disease",
    gbd: cause(493, "Ischaemic heart disease"),
    organ: "heart",
    alsoCalled: ["heart disease", "coronary heart disease", "heart attack"],
  },
  {
    id: "gbd-cause-494",
    label: "Stroke",
    inSentence: "stroke",
    gbd: cause(494, "Stroke"),
    organ: "brain",
    alsoCalled: ["stroke", "brain attack", "cerebrovascular disease"],
  },
  {
    id: "gbd-cause-589",
    label: "Chronic kidney disease",
    inSentence: "chronic kidney disease",
    gbd: cause(589, "Chronic kidney disease"),
    organ: "kidney",
    alsoCalled: ["kidney disease", "CKD"],
  },
];

/**
 * Risk → cause pairs GBD models (gbd-mapping's `affected_causes`). High
 * glucose and type 2 diabetes was dropped: glucose is how diabetes is
 * diagnosed, so the link mostly restated the disease.
 */
export const POPULATION_PAIRS: readonly Readonly<{ risk: number; cause: number }>[] = [
  { risk: 107, cause: 493 },
  { risk: 107, cause: 494 },
  { risk: 107, cause: 589 },
  { risk: 105, cause: 589 },
  { risk: 367, cause: 493 },
];

const dotOf = (kind: GbdTarget["kind"], id: number): PopulationDot => {
  const dot = DOTS.find((entry) => entry.gbd.kind === kind && entry.gbd.id === id);
  if (dot === undefined) throw new Error(`no population dot for ${kind} ${id}`);
  return dot;
};

const gbdCode = (target: GbdTarget): MapCode => ({
  system: target.kind === "cause" ? SYSTEM.gbdCause : SYSTEM.gbdRisk,
  code: String(target.id),
});

/** The GBD code first, then every code we hold that matches it. */
const codesOf = (target: GbdTarget): MapCode[] => [
  gbdCode(target),
  ...GBD_MATCHES.filter((row) => row.gbd.kind === target.kind && row.gbd.id === target.id)
    .flatMap((row) => row.codes)
    .map(({ system, code }) => ({ system, code })),
];

const groupOf = (selection: PopulationSelection): string =>
  `${selection.place}, ${selection.year}, ${selection.sex}, ${selection.age}`;

const whole = (value: number): string => Math.round(value).toLocaleString("en-GB");

const rangeOf = (figure: PopulationFigure): string =>
  figure.lower === null || figure.upper === null
    ? ""
    : ` (range ${whole(figure.lower)}–${whole(figure.upper)})`;

/**
 * The share leads when the cause's total for the same group is imported. It
 * carries no range: one built from two separate ranges would be wrong.
 */
const sizeOf = (
  figure: PairFigure,
  causeDot: PopulationDot,
  riskDot: PopulationDot,
  group: string,
): string => {
  const { attributed, total } = figure;
  const rate = `${whole(attributed.val)} per 100,000${rangeOf(attributed)}`;
  if (total === null || total.val <= 0) {
    return `${group}: about ${whole(attributed.val)} healthy years lost per 100,000 people${rangeOf(attributed)}.`;
  }
  const share = Math.round((attributed.val / total.val) * 100);
  return `In ${group}, GBD puts about ${share} in 100 of the healthy years lost to ${causeDot.inSentence} down to ${riskDot.inSentence}: ${rate}.`;
};

const textOf = (causeDot: PopulationDot, riskDot: PopulationDot): string =>
  `GBD counts part of the healthy years lost to ${causeDot.inSentence} across a population as due to ${riskDot.inSentence}. It is about a group, not you.`;

export const populationView = (imported: GbdImported): PopulationView => {
  if (imported.importedOn === null)
    return { kind: "empty", message: POPULATION_EMPTY_MESSAGE };
  const causes = new Set(imported.causeIds);
  const risks = new Set(imported.riskIds);
  const present = POPULATION_PAIRS.filter(
    (pair) => risks.has(pair.risk) && causes.has(pair.cause),
  );
  if (present.length === 0)
    return { kind: "empty", message: POPULATION_NO_MATCH_MESSAGE };
  const selection = imported.selection ?? null;
  if (selection === null) return { kind: "empty", message: POPULATION_CHOOSE_MESSAGE };
  const group = groupOf(selection);

  const links: MapLink[] = present.flatMap((pair): MapLink[] => {
    const figure = imported.figures?.get(figureKey(pair.risk, pair.cause));
    if (figure === undefined) return [];
    const riskDot = dotOf("risk", pair.risk);
    const causeDot = dotOf("cause", pair.cause);
    return [
      {
        id: `population-${pair.risk}-${pair.cause}`,
        from: riskDot.id,
        to: causeDot.id,
        kind: "population",
        suggestedBy: null,
        accepted: true,
        at: imported.importedOn as string,
        text: textOf(causeDot, riskDot),
        sources: [
          { label: GBD_LOCAL_ATTRIBUTION, ref: GBD_RESULTS_TOOL },
          {
            label: `Global Burden of Disease Study ${GBD_LOCAL_RELEASE}, IHME`,
            ref: "https://www.healthdata.org/research-analysis/gbd",
          },
          GBD_MAPPING_SOURCE,
        ],
        window: null,
        confidence: {
          level: "high",
          reason: `GBD models ${riskDot.inSentence} as a risk for ${causeDot.inSentence}.`,
        },
        size: sizeOf(figure, causeDot, riskDot, group),
        next: null,
      },
    ];
  });
  if (links.length === 0)
    return { kind: "empty", message: populationNoFigureMessage(selection) };

  const used = new Set(links.flatMap((link) => [link.from, link.to]));
  const dots: MapDot[] = DOTS.filter((dot) => used.has(dot.id)).map((dot) => ({
    id: dot.id,
    label: dot.label,
    views: ["population"],
    codes: codesOf(dot.gbd),
    organ: dot.organ,
    alsoCalled: [...dot.alsoCalled],
  }));
  return { kind: "view", dots, links, next: POPULATION_NEXT };
};

/**
 * GBD's longest location names, shortened for a sentence. Anything not listed
 * is used as IHME names it.
 */
const SHORT_PLACES: Readonly<Record<string, string>> = {
  "United Kingdom of Great Britain and Northern Ireland": "the UK",
  "United States of America": "the USA",
  "Democratic Republic of the Congo": "DR Congo",
  "Lao People's Democratic Republic": "Laos",
  "Democratic People's Republic of Korea": "North Korea",
  "Iran (Islamic Republic of)": "Iran",
  "Venezuela (Bolivarian Republic of)": "Venezuela",
  "Bolivia (Plurinational State of)": "Bolivia",
  "United Republic of Tanzania": "Tanzania",
  "Republic of Moldova": "Moldova",
  "Syrian Arab Republic": "Syria",
  "Russian Federation": "Russia",
};

export const shortPlace = (name: string): string => SHORT_PLACES[name] ?? name;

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
