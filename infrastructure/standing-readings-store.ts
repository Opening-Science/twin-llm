import "server-only";

import type { ObservationDraft } from "@/packages/personal-data/types";

import { database } from "./database";
import { type FieldCipher, newRowId, openNumber, sealNullable } from "./field-cipher";
import { cipherForUser } from "./field-cipher-runtime";
import { observationRow } from "./personal-data-store";

/**
 * The standing dataset of Apple Health readings the Mac app passes on from
 * the paired iPhone (POST /api/app/readings, docs/mac-app.md). One per
 * person, kind `apple-health`, found by the keyed hash of a fixed marker in
 * place of a file hash, so it never clashes with an export.zip import and
 * two first shares cannot make two. Its rows are sealed as an import's are;
 * each carries a keyed hash of its source reference, so a resent day or
 * sample replaces its row. Deleting the dataset in Customize · Data stops
 * the sharing: the next batch finds none.
 */

const DATASETS = "personal_datasets";
const OBSERVATIONS = "personal_observations";

/** Stands in for a file hash: never a real SHA-256, so no import matches it. */
export const STANDING_MARKER = "apple-health:standing-readings:v1";
export const STANDING_NAME = "Apple Health from your iPhone";
const STANDING_FILE = "Shared from your iPhone";

export type StandingCounts = Readonly<{
  stored: number;
  replaced: number;
  unchanged: number;
}>;

export type StandingOutcome = StandingCounts | "removed";

const TRANSACTION_TIMEOUT_MS = 60_000;

const sourceIndex = (cipher: FieldCipher, sourceRef: string): string =>
  cipher.index(OBSERVATIONS, "source", sourceRef);

const sourceIndexes = (cipher: FieldCipher, sourceRef: string): readonly string[] =>
  cipher.indexes(OBSERVATIONS, "source", sourceRef);

/** The last reading of each source reference in the batch: a resent one wins. */
export const lastOfEach = (
  drafts: readonly ObservationDraft[],
): readonly ObservationDraft[] => [
  ...new Map(drafts.map((draft) => [draft.sourceRef, draft])).values(),
];

const sameReading = (
  a: Readonly<{
    value: number;
    unit: string;
    effectiveAt: Date;
    effectivePrecision: string;
  }>,
  b: ObservationDraft,
): boolean =>
  a.value === b.value &&
  a.unit === b.unit &&
  a.effectiveAt.getTime() === b.effectiveAt.getTime() &&
  a.effectivePrecision === b.effectivePrecision;

/**
 * Stores a batch in the person's standing dataset: new readings added,
 * changed ones replaced in place, the same ones left. `start` creates the
 * dataset when it is missing; without it, a missing dataset is "removed"
 * and nothing is stored. One transaction, with the dataset's count and
 * dates kept in step. Callers run one batch per person at a time.
 */
export const appendStandingReadings = async (
  userId: string,
  drafts: readonly ObservationDraft[],
  start: boolean,
): Promise<StandingOutcome> => {
  // Every key is derived before the transaction opens: a write that cannot
  // encrypt is not made.
  const cipher = await cipherForUser(userId);
  const readings = lastOfEach(drafts);
  const markerIndexes = [...cipher.indexes(DATASETS, "sha256", STANDING_MARKER)];
  const lookups = readings.map((draft) => ({
    draft,
    current: sourceIndex(cipher, draft.sourceRef),
    all: sourceIndexes(cipher, draft.sourceRef),
  }));

  return database().$transaction(
    async (tx) => {
      const found = await tx.personalDataset.findFirst({
        where: { userId, sha256Index: { in: markerIndexes } },
        select: { id: true },
      });
      if (found === null && !start) return "removed" as const;
      const datasetId = found?.id ?? newRowId();
      if (found === null) {
        const seal = (column: string, value: string) =>
          cipher.sealText(DATASETS, column, datasetId, value);
        await tx.personalDataset.create({
          data: {
            id: datasetId,
            userId,
            kind: "apple-health",
            name: seal("name", STANDING_NAME),
            sourceFileName: seal("source_file_name", STANDING_FILE),
            sha256: seal("sha256", STANDING_MARKER),
            sha256Index: cipher.index(DATASETS, "sha256", STANDING_MARKER),
            byteSize: 0,
            rowCount: 0,
            firstAt: null,
            lastAt: null,
            genomeBuild: null,
            status: "ready",
          },
          select: { id: true },
        });
      }

      const existing =
        lookups.length === 0
          ? []
          : await tx.personalObservation.findMany({
              where: {
                datasetId,
                sourceIndex: { in: lookups.flatMap((lookup) => [...lookup.all]) },
              },
              select: {
                id: true,
                sourceIndex: true,
                value: true,
                unit: true,
                effectiveAt: true,
                effectivePrecision: true,
              },
            });
      const byIndex = new Map(existing.map((row) => [row.sourceIndex, row]));
      const ids = { datasetId, userId };
      const counts = { stored: 0, replaced: 0, unchanged: 0 };
      const added = [];
      for (const { draft, current, all } of lookups) {
        const row = all
          .map((index) => byIndex.get(index))
          .find((hit) => hit !== undefined);
        if (row === undefined) {
          added.push({ ...observationRow(cipher, ids, draft), sourceIndex: current });
          counts.stored += 1;
          continue;
        }
        const stored = {
          value: openNumber(cipher, OBSERVATIONS, "value", row.id, row.value),
          unit: cipher.openText(OBSERVATIONS, "unit", row.id, row.unit),
          effectiveAt: row.effectiveAt,
          effectivePrecision: row.effectivePrecision,
        };
        if (sameReading(stored, draft) && row.sourceIndex === current) {
          counts.unchanged += 1;
          continue;
        }
        const {
          id: _id,
          datasetId: _d,
          userId: _u,
          ...fields
        } = observationRow(cipher, ids, draft, row.id);
        await tx.personalObservation.update({
          where: { id: row.id },
          data: { ...fields, sourceIndex: current },
          select: { id: true },
        });
        if (sameReading(stored, draft)) counts.unchanged += 1;
        else counts.replaced += 1;
      }
      if (added.length > 0) await tx.personalObservation.createMany({ data: added });

      const span = await tx.personalObservation.aggregate({
        where: { datasetId },
        _count: { _all: true },
        _min: { effectiveAt: true },
        _max: { effectiveAt: true },
      });
      const iso = (date: Date | null) => (date === null ? null : date.toISOString());
      await tx.personalDataset.update({
        where: { id: datasetId },
        data: {
          rowCount: span._count._all,
          firstAt: sealNullable(
            cipher,
            DATASETS,
            "first_at",
            datasetId,
            iso(span._min.effectiveAt),
          ),
          lastAt: sealNullable(
            cipher,
            DATASETS,
            "last_at",
            datasetId,
            iso(span._max.effectiveAt),
          ),
        },
        select: { id: true },
      });
      return counts;
    },
    { timeout: TRANSACTION_TIMEOUT_MS },
  );
};
