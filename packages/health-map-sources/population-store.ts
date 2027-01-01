import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  GBD_AGE_IDS,
  GBD_MEASURE_IDS,
  GBD_METRIC_IDS,
} from "@/packages/gbd-local/constants";
import {
  findGbdEstimates,
  gbdCatalog,
  gbdImportSource,
} from "@/packages/gbd-local/store";

import {
  figureKey,
  type GbdImported,
  type PairFigure,
  type PopulationFigure,
  type PopulationSelection,
  POPULATION_PAIRS,
} from "./population";

/** The group the person chose, by GBD ids, with its words for the sentence. */
export type PopulationChoice = Readonly<{
  locationId: number;
  sexId: number;
  ageId: number;
  year: number;
  words: Omit<PopulationSelection, "ageStandardised">;
}>;

/**
 * What the population view needs from the local GBD store: the cause and risk
 * ids in the imported rows, the latest import's day and, for a chosen group,
 * each pair's DALY rate with the cause's own total for that exact group. Only
 * exact rows: never a nearest place, year or age.
 */
export const gbdImported = async (
  db: PrismaClient,
  choice: PopulationChoice | null,
): Promise<GbdImported> => {
  const [catalog, source] = await Promise.all([gbdCatalog(db), gbdImportSource(db)]);
  const base = {
    causeIds: catalog.causes.map((entry) => entry.id),
    riskIds: catalog.risks.map((entry) => entry.id),
    importedOn: source.importedOn,
  };
  if (choice === null) return { ...base, selection: null };

  const one = async (
    causeId: number,
    reiId: number | null,
  ): Promise<PopulationFigure | null> => {
    const [row] = await findGbdEstimates(db, {
      measureId: GBD_MEASURE_IDS.dalys,
      metricId: GBD_METRIC_IDS.rate,
      sexId: choice.sexId,
      ageId: choice.ageId,
      years: [choice.year],
      locationIds: [choice.locationId],
      causeId,
      reiId,
      take: 1,
    });
    return row === undefined
      ? null
      : { val: row.val, lower: row.lower, upper: row.upper };
  };

  const figures = new Map<string, PairFigure>();
  for (const pair of POPULATION_PAIRS) {
    const attributed = await one(pair.cause, pair.risk);
    if (attributed === null) continue;
    figures.set(figureKey(pair.risk, pair.cause), {
      attributed,
      total: await one(pair.cause, null),
    });
  }
  const ageStandardised = GBD_AGE_IDS.age_standardized.some((id) => id === choice.ageId);
  return { ...base, selection: { ...choice.words, ageStandardised }, figures };
};
