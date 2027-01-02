import "server-only";

import { z } from "zod";

import {
  RSID_GENOTYPES_APP,
  type RsidGenotypeRow,
} from "@/packages/ark-adapter/rsid-genotypes";

import { type AppendInput, appendInTransaction } from "@/packages/audit/append";

import { database } from "./database";
import { type FieldCipher, openJson, plainCipher, sealJson } from "./field-cipher";
import { cipherForActor, cipherForUser } from "./field-cipher-runtime";

/**
 * The released Ark report, stored locally so the dashboard and the genome
 * chat tools read it without asking the Ark (and the owner's phone) again.
 *
 * Two features read it (the Digital Twin dashboard writes and shows it; chat
 * reads it for `genome_report` and `dna_ask`), so it lives here. Callers gate
 * on the genome policy first; this module only reads and writes rows.
 *
 * A person's own report is sealed with their keys (#141): `rows` and
 * `report` open only while their vault is unlocked. A synthetic subject's
 * report is public by design and stays plain.
 *
 * Each of a person's reports says whose DNA it was made from (`origin`):
 * their own, a test genome, or not known. An Ark can hold a test genome, so
 * only "own" ever counts as the person's own: the chat and the twin page read
 * `latestOwnGenomeReport`, never the newest report. New and existing reports
 * are "unknown" until the person says which.
 */

const TABLE = "genome_reports";

const parseRows = (cipher: FieldCipher, id: string, stored: string) =>
  rowsSchema.safeParse(openJson(cipher, TABLE, "rows", id, stored));

export const GENOME_REPORT_ORIGINS = ["own", "test", "unknown"] as const;
export type GenomeReportOrigin = (typeof GENOME_REPORT_ORIGINS)[number];
/** What a person may set: "unknown" is only where a report starts. */
export type MarkedGenomeReportOrigin = Exclude<GenomeReportOrigin, "unknown">;

const toOrigin = (value: string): GenomeReportOrigin =>
  value === "own" || value === "test" ? value : "unknown";

export type StoredGenomeReport = Readonly<{
  id: string;
  app: string;
  origin: GenomeReportOrigin;
  arkBuild: string | null;
  rows: readonly RsidGenotypeRow[];
  releasedAt: string;
}>;

const rowSchema = z.object({
  rsid: z.string(),
  chromosome: z.string().nullable(),
  position: z.number().int().positive().nullable(),
  reference: z.string().nullable(),
  genotype: z.string().nullable(),
  /** rsid-genotypes 0.2.0: false when the site's optional grant was not mounted. */
  granted: z.boolean().optional(),
});

const rowsSchema = z.array(rowSchema);

const SELECT_STORED = {
  id: true,
  app: true,
  origin: true,
  arkBuild: true,
  rows: true,
  releasedAt: true,
} as const;

type StoredRow = Readonly<{
  id: string;
  app: string;
  origin: string;
  arkBuild: string | null;
  rows: string;
  releasedAt: Date;
}>;

const openStored = (cipher: FieldCipher, row: StoredRow): StoredGenomeReport | null => {
  const rows = parseRows(cipher, row.id, row.rows);
  if (!rows.success) {
    console.error("[genome] stored report rows do not parse", row.id);
    return null;
  }
  return {
    id: row.id,
    app: row.app,
    origin: toOrigin(row.origin),
    arkBuild: row.arkBuild,
    rows: rows.data,
    releasedAt: row.releasedAt.toISOString(),
  };
};

/**
 * The newest rsid-genotypes report the signed-in actor (`User.clerkId`) said
 * is made from their own DNA, or null. A test or unmarked report is never
 * returned here, however new.
 */
export const latestOwnGenomeReport = async (
  clerkId: string,
): Promise<StoredGenomeReport | null> => {
  const row = await database().genomeReport.findFirst({
    where: {
      app: RSID_GENOTYPES_APP,
      isSynthetic: false,
      origin: "own",
      user: { clerkId },
    },
    orderBy: { releasedAt: "desc" },
    select: SELECT_STORED,
  });
  return row === null ? null : openStored(cipherForActor(clerkId), row);
};

/** How many of a person's other reports (test or unmarked) the page shows. */
export const OTHER_REPORTS_SHOWN = 10;

/**
 * The actor's reports that are not marked as their own (test genomes and
 * unmarked ones), newest first. The twin page shows them apart from the
 * person's own, each with its mark, so a test genome is never read as theirs.
 */
export const otherGenomeReports = async (
  clerkId: string,
): Promise<readonly StoredGenomeReport[]> => {
  const rows = await database().genomeReport.findMany({
    where: {
      app: RSID_GENOTYPES_APP,
      isSynthetic: false,
      origin: { not: "own" },
      user: { clerkId },
    },
    orderBy: { releasedAt: "desc" },
    take: OTHER_REPORTS_SHOWN,
    select: SELECT_STORED,
  });
  const cipher = cipherForActor(clerkId);
  return rows.flatMap((row) => openStored(cipher, row) ?? []);
};

/**
 * Sets whose DNA one of the actor's own reports was made from, and writes its
 * audit row in the same transaction: the mark never changes without its row.
 * Only a report of this actor (not a synthetic one) is changed; `marked` is
 * false when there is none with that id. Opens nothing.
 */
export const markGenomeReport = async (
  clerkId: string,
  id: string,
  origin: MarkedGenomeReportOrigin,
  log: (marked: boolean) => AppendInput,
): Promise<boolean> =>
  database().$transaction(async (tx) => {
    const updated = await tx.genomeReport.updateMany({
      where: { id, isSynthetic: false, user: { clerkId } },
      data: { origin },
    });
    const marked = updated.count === 1;
    await appendInTransaction(tx, log(marked));
    return marked;
  });

export type NewGenomeReport = Readonly<{
  userId: string;
  arkBuild: string | null;
  rows: readonly RsidGenotypeRow[];
  report: string;
}>;

export const saveGenomeReport = async (
  input: NewGenomeReport,
): Promise<StoredGenomeReport> => {
  const cipher = await cipherForUser(input.userId);
  const id = crypto.randomUUID();
  const row = await database().genomeReport.create({
    data: {
      id,
      userId: input.userId,
      app: RSID_GENOTYPES_APP,
      arkBuild: input.arkBuild,
      rows: sealJson(cipher, TABLE, "rows", id, input.rows),
      report: cipher.sealText(TABLE, "report", id, input.report),
    },
    select: { id: true, app: true, origin: true, arkBuild: true, releasedAt: true },
  });
  return {
    id: row.id,
    app: row.app,
    origin: toOrigin(row.origin),
    arkBuild: row.arkBuild,
    rows: input.rows,
    releasedAt: row.releasedAt.toISOString(),
  };
};

export type NewSyntheticGenomeReport = Readonly<{
  subjectRef: string;
  arkBuild: string | null;
  rows: readonly RsidGenotypeRow[];
  report: string;
}>;

export type SyntheticSaveResult = "saved" | "no_subject" | "not_synthetic";

/**
 * A synthetic subject's report (`scripts/genome-synth`), flagged synthetic and
 * tied to the warehouse subject instead of a user. Refuses a subject that is
 * not in the warehouse or not synthetic, so a person's data can never be
 * written this way. Replaces the subject's earlier synthetic report, so a
 * re-run does not add rows.
 */
export const replaceSyntheticGenomeReport = async (
  input: NewSyntheticGenomeReport,
  allowedCohort: (cohortId: string) => boolean,
): Promise<SyntheticSaveResult> => {
  const subject = await database().subject.findUnique({
    where: { subjectRef: input.subjectRef },
    select: { isSynthetic: true, cohortId: true },
  });
  if (subject === null) return "no_subject";
  if (!subject.isSynthetic || !allowedCohort(subject.cohortId)) return "not_synthetic";
  await database().$transaction([
    database().genomeReport.deleteMany({
      where: { subjectRef: input.subjectRef, app: RSID_GENOTYPES_APP, isSynthetic: true },
    }),
    database().genomeReport.create({
      data: {
        subjectRef: input.subjectRef,
        isSynthetic: true,
        app: RSID_GENOTYPES_APP,
        arkBuild: input.arkBuild,
        rows: sealJson(plainCipher, TABLE, "rows", input.subjectRef, input.rows),
        report: input.report,
      },
      select: { id: true },
    }),
  ]);
  return "saved";
};
