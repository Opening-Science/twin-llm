// Genes and Population links and related reading for the health map (plan step 5).
// `papers-search.ts` is server-only and imported on its own.
export {
  GBD_LEFT_OUT,
  GBD_MAPPING_SOURCE,
  GBD_MATCHES,
  gbdMatchOf,
  type GbdMatch,
  type GbdTarget,
} from "./gbd-match";
export { GENE_LINKS, genesView } from "./genes";
export {
  MAX_RELATED,
  paperTopic,
  relatedReading,
  type RelatedReading,
  type RelatedResult,
  type PaperHit,
  type PaperSearch,
} from "./papers";
export {
  figureKey,
  POPULATION_CHOOSE_MESSAGE,
  POPULATION_EMPTY_MESSAGE,
  POPULATION_NEXT,
  POPULATION_NO_MATCH_MESSAGE,
  POPULATION_PAIRS,
  populationNoFigureMessage,
  shortPlace,
  populationCoverageNote,
  populationView,
  type GbdImported,
  type PairFigure,
  type PopulationFigure,
  type PopulationSelection,
  type PopulationView,
} from "./population";
export * from "./shape";
