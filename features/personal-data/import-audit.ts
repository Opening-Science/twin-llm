import type { AppendInput } from "@/packages/audit/append";
import { datasetKeyRef, ownerKeyRef } from "@/packages/audit/subject-keys";
import { type ImportKind, isGenomeImportKind } from "@/packages/personal-data/types";

/**
 * Audit rows for imported personal data. Pure builders, so a test can check
 * every field: kinds, ids, counts, byte sizes and the file's SHA-256 only.
 * Never a value, a unit, a code, a test or column name, a dataset name or a
 * file name, and never a hash of any of those (a short value is easy to
 * recover from its hash by trying them all). The file's own SHA-256 covers
 * the whole file, so it says nothing about any one value; but whoever holds
 * the file can confirm it was imported, so every row's digests are keyed
 * (`keyRef` below) rather than plain SHA-256.
 *
 * A genome VCF's rows carry no SHA-256 either: a small VCF is a known header
 * and a handful of genotypes, few enough to recover from the file's hash by
 * trying them all. Its rows hold the kind, byte size and counts only.
 */

export const PERSONAL_DATA_AUDIT = {
  review: "personal-data.review",
  save: "personal-data.save",
  list: "personal-data.list",
  rename: "personal-data.rename",
  delete: "personal-data.delete",
} as const;

export type AuditContext = Readonly<{ actor: string; sessionId: string }>;

type AuditedFile = Readonly<{
  kind: ImportKind | null;
  byteSize: number;
  sha256: string | null;
}>;

/** The file facts a row may hold: no SHA-256 for a genome file. */
export const fileArgs = (
  file: AuditedFile,
): Readonly<{ kind: ImportKind | null; bytes: number; sha256: string | null }> => ({
  kind: file.kind,
  bytes: file.byteSize,
  sha256: file.kind !== null && isGenomeImportKind(file.kind) ? null : file.sha256,
});

/**
 * Whose audit key digests a row (docs/privacy-design.md 2.8): the dataset's
 * for a row about one stored dataset, destroyed when it is deleted; the
 * person's for the rest (a review, a refused save, the list, the delete row
 * itself, written after the dataset's key is gone), destroyed with them.
 */
type KeyOwner = Readonly<{ datasetId: string }> | "owner";

const event = (
  context: AuditContext,
  tool: string,
  args: Readonly<Record<string, string | number | null>>,
  result: Readonly<Record<string, string | number | boolean | null>>,
  rowCount: number,
  keyOwner: KeyOwner = "owner",
): AppendInput => ({
  actor: context.actor,
  sessionId: context.sessionId,
  subjectRef: null,
  keyRef:
    keyOwner === "owner" ? ownerKeyRef(context.actor) : datasetKeyRef(keyOwner.datasetId),
  tool,
  args,
  result,
  rowCount,
});

export type ReviewCounts = Readonly<{ rowsToStore: number; unmapped: number }>;

/** A parse for review: stored nothing. `refused` names why the file was refused. */
export const reviewEvent = (
  context: AuditContext,
  file: AuditedFile,
  outcome: Readonly<{ refused: string } | ReviewCounts>,
): AppendInput =>
  event(
    context,
    PERSONAL_DATA_AUDIT.review,
    fileArgs(file),
    "refused" in outcome
      ? { stored: false, refused: outcome.refused }
      : { stored: false, rows: outcome.rowsToStore, unmapped: outcome.unmapped },
    0,
  );

export const saveEvent = (
  context: AuditContext,
  file: AuditedFile,
  outcome: Readonly<
    { refused: string } | { datasetId: string; rows: number; unmapped: number }
  >,
): AppendInput =>
  "refused" in outcome
    ? event(
        context,
        PERSONAL_DATA_AUDIT.save,
        fileArgs(file),
        { stored: false, refused: outcome.refused },
        0,
      )
    : event(
        context,
        PERSONAL_DATA_AUDIT.save,
        fileArgs(file),
        {
          stored: true,
          dataset_id: outcome.datasetId,
          rows: outcome.rows,
          unmapped: outcome.unmapped,
        },
        outcome.rows,
        { datasetId: outcome.datasetId },
      );

/** The page read the person's dataset list: ids and counts, no rows. */
export const listEvent = (
  context: AuditContext,
  datasets: readonly Readonly<{ id: string; rowCount: number }>[],
  /** Scan subjects whose names were opened for the GPX picker. */
  subjects: number = 0,
): AppendInput =>
  event(
    context,
    PERSONAL_DATA_AUDIT.list,
    {},
    { datasets: datasets.length, subjects },
    datasets.length,
  );

export const renameEvent = (
  context: AuditContext,
  datasetId: string,
  found: boolean,
): AppendInput =>
  event(context, PERSONAL_DATA_AUDIT.rename, { dataset_id: datasetId }, { found }, 0, {
    datasetId,
  });

export const deleteEvent = (
  context: AuditContext,
  datasetId: string,
  rowsDeleted: number | null,
): AppendInput =>
  event(
    context,
    PERSONAL_DATA_AUDIT.delete,
    { dataset_id: datasetId },
    { found: rowsDeleted !== null, rows_deleted: rowsDeleted ?? 0 },
    rowsDeleted ?? 0,
  );
