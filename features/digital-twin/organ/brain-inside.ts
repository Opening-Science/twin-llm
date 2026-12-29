import { type BrainNode, UNSURE_REGIONS } from "@/packages/anatomy/brain-regions";

/**
 * The page of the brain's deep parts (#1336), `/digital-twin/organ/deep-brain`:
 * the outer brain turns to glass and the parts inside it are drawn and named.
 * Which region belongs to which part; the drawing is in `brain-pieces.ts`.
 */
export const DEEP_BRAIN = "deep-brain";

export const DEEP_BRAIN_TITLE = "Deep parts of the brain";

/** The parts named inside the brain, from the top down, in the order the page lists them. */
export const INSIDE_PARTS = {
  "corpus-callosum": "Corpus callosum",
  fornix: "Fornix",
  // Not "ventricles" alone: the heart has some too, and this is a page's address.
  "brain-ventricles": "Ventricles",
  "basal-ganglia": "Basal ganglia",
  thalamus: "Thalamus",
  hypothalamus: "Hypothalamus",
  hippocampus: "Hippocampus",
  amygdala: "Amygdala",
} as const;

export type InsidePart = keyof typeof INSIDE_PARTS;

export const INSIDE_PART_IDS = Object.keys(INSIDE_PARTS) as readonly InsidePart[];

/**
 * The parts with a page of their own, which names their regions. The corpus
 * callosum and the fornix are one region each, so a page would name nothing more.
 */
export const DEEP_PART_PAGES = [
  "brain-ventricles",
  "basal-ganglia",
  "thalamus",
  "hypothalamus",
  "hippocampus",
  "amygdala",
] as const satisfies readonly InsidePart[];

export type DeepPartPage = (typeof DEEP_PART_PAGES)[number];

export const isDeepPartPage = (value: string | null): value is DeepPartPage =>
  value !== null && (DEEP_PART_PAGES as readonly string[]).includes(value);

/** Parts taken from single regions: the others of their area are other parts, or not drawn. */
const BY_REGION: ReadonlyMap<string, InsidePart> = new Map([
  ["corpus_callosum", "corpus-callosum"],
  ["fornix", "fornix"],
  // Without the gyrus around it, which is part of the brain's surface.
  ["head_of_hippocampus", "hippocampus"],
  ["body_of_hippocampus", "hippocampus"],
  ["tail_of_hippocampus", "hippocampus"],
]);

/**
 * The areas whose regions together are one part. The file's own `thalamus`,
 * `hypothalamus` and `amygdaloid_complex` are only what lies between the others.
 */
const BY_AREA: ReadonlyMap<string | null, InsidePart> = new Map([
  ["amygdala", "amygdala"],
  ["basal-ganglia", "basal-ganglia"],
  ["hypothalamus", "hypothalamus"],
  ["thalamus", "thalamus"],
  // With a gap: the region between body and posterior horn lies elsewhere in the file.
  ["ventricles", "brain-ventricles"],
]);

/** The part inside the brain a region belongs to; null for every other region. */
export const insidePartOf = ({
  key,
  area,
}: Pick<BrainNode, "key" | "area">): InsidePart | null =>
  UNSURE_REGIONS.has(key) ? null : (BY_REGION.get(key) ?? BY_AREA.get(area) ?? null);
