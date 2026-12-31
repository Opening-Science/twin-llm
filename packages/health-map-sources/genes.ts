/**
 * The Genes view: a few well understood variants from the synthetic report's
 * catalogue (scripts/genome-synth/variants.tsv), each joined to a trait by a
 * published paper. The wording is about groups of people, never a result about the
 * person, and no dot says which allele anyone carries. APOE and MTHFR are left
 * out: APOE carries dementia risk, and MTHFR's evidence is contested. ACTN3
 * was dropped: "rarer among elite sprinters" taught a person too little.
 *
 * Each text, size and reason was checked against the papers' PubMed abstracts
 * on 31 Dec 2026 (PMIDs 10233211, 11788828, 17159977). `at` is the first
 * paper's issue date, as the first of its month.
 */
import type { TwinFocusOrgan } from "@/packages/anatomy/twin-focus";

import { SYSTEM, type MapDot, type MapLink, type NextStep } from "./shape";

type GeneLinkSpec = Readonly<{
  rsid: string;
  gene: string;
  variantLabel: string;
  traitId: string;
  traitLabel: string;
  organ: TwinFocusOrgan | null;
  text: string;
  at: string;
  /** The first paper is the one the link rests on. */
  papers: readonly Readonly<{ label: string; doi: string }>[];
  confidence: MapLink["confidence"];
  /** The paper's effect, in plain words, or null when its abstract gives none. */
  size: string | null;
  next: NextStep;
  variantAlsoCalled: readonly string[];
  traitAlsoCalled: readonly string[];
}>;

const GROUPS = "It is about groups of people, not a result about you.";

export const GENE_LINKS: readonly GeneLinkSpec[] = [
  {
    rsid: "rs762551",
    gene: "CYP1A2",
    variantLabel: "CYP1A2 variant",
    traitId: "trait-caffeine-breakdown",
    traitLabel: "Caffeine breakdown",
    organ: "liver",
    text: `Published research ties this CYP1A2 variant to how fast caffeine is broken down, in people who smoke. ${GROUPS}`,
    at: "1999-04-01",
    papers: [
      {
        label:
          "Sachse et al. 1999, British Journal of Clinical Pharmacology 47:445–449 (breakdown product to caffeine in smokers: 1.37 with two A copies, 0.88 with one)",
        doi: "10.1046/j.1365-2125.1999.00898.x",
      },
    ],
    confidence: {
      level: "low",
      reason:
        "One study: a difference in 51 smokers, and none that was significant in 185 non-smokers.",
    },
    size: "Among 51 smokers, those with two copies of the A form broke caffeine down faster than the others. In 185 non-smokers no clear difference was seen.",
    next: {
      text: "Look at whether your own sleep differs on days with late coffee: your log says more about you than this variant.",
      sources: [],
      openQuestion: true,
    },
    variantAlsoCalled: ["CYP1A2", "rs762551", "caffeine gene"],
    traitAlsoCalled: ["caffeine", "coffee", "caffeine metabolism"],
  },
  {
    rsid: "rs4988235",
    gene: "MCM6",
    variantLabel: "Lactase persistence variant",
    traitId: "trait-milk-sugar",
    traitLabel: "Milk sugar digestion",
    organ: null,
    text: `In Europeans, this variant near the lactase gene goes with digesting milk sugar as an adult. In studies in Tanzania, Kenya and Sudan, other variants did, so this one alone says little for many people. ${GROUPS}`,
    at: "2002-02-01",
    papers: [
      {
        label: "Enattah et al. 2002, Nature Genetics 30:233–237",
        doi: "10.1038/ng826",
      },
      {
        label:
          "Tishkoff et al. 2007, Nature Genetics 39:31–40 (other variants in Tanzania, Kenya and Sudan)",
        doi: "10.1038/ng1946",
      },
    ],
    confidence: {
      level: "medium",
      reason:
        "Well supported in Europeans: nine Finnish families, then 236 people from four populations. In 470 people from Tanzania, Kenya and Sudan, three other variants went with the trait.",
    },
    size: null,
    next: {
      text: "Ask whether milk has ever troubled you: how you feel says more than the variant.",
      sources: [],
      openQuestion: true,
    },
    variantAlsoCalled: ["LCT", "MCM6", "rs4988235", "lactase"],
    traitAlsoCalled: ["lactose", "lactose intolerance", "milk"],
  },
];

const variantId = (rsid: string): string => `variant-${rsid}`;

export const genesView = (): Readonly<{
  dots: readonly MapDot[];
  links: readonly MapLink[];
}> => ({
  dots: GENE_LINKS.flatMap((spec): MapDot[] => [
    {
      id: variantId(spec.rsid),
      label: spec.variantLabel,
      views: ["genes"],
      codes: [{ system: SYSTEM.rsid, code: spec.rsid }],
      organ: spec.organ,
      alsoCalled: [...spec.variantAlsoCalled],
    },
    {
      id: spec.traitId,
      label: spec.traitLabel,
      views: ["genes"],
      codes: [],
      organ: spec.organ,
      alsoCalled: [...spec.traitAlsoCalled],
    },
  ]),
  links: GENE_LINKS.map((spec) => ({
    id: `gene-${spec.rsid}`,
    from: variantId(spec.rsid),
    to: spec.traitId,
    kind: "research",
    suggestedBy: null,
    accepted: true,
    at: spec.at,
    text: spec.text,
    sources: spec.papers.map(({ label, doi }) => ({
      label,
      ref: `https://doi.org/${doi}`,
    })),
    window: null,
    confidence: spec.confidence,
    size: spec.size,
    next: spec.next,
  })),
});
