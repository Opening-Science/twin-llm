import { unzipSync } from "fflate";
import { z } from "zod";

import { COLLECTION_TO_SCOPE, type VitronicMeasurementSets } from "./measurement-sets";
import { MEASUREMENT_COLLECTIONS } from "./paths";

/**
 * A BodyLoop file export: per scan, `NN_<name>.glb` (the mesh) and
 * `NN_<name>.zip` holding a scan record (viatar), the person's record (proband)
 * and the measurement sets. The import reads only the scan record and the
 * measurements; the person's record (names, birth date, address, contact,
 * upload credentials) is never decompressed, read or sent.
 */

/** What is sent of a scan record: its ids and when it was taken, nothing else. */
export const exportScanSchema = z
  .object({
    viatar_id: z.number().int().positive(),
    proband_id: z.number().int(),
    crtime: z.string().max(64).optional(),
  })
  .strict();
export type ExportScan = z.infer<typeof exportScanSchema>;

/** The measurement collections, as the scanner names them; nothing else. */
export const exportMeasurementsSchema = z
  .object(
    Object.fromEntries(
      MEASUREMENT_COLLECTIONS.map((name) => [name, z.array(z.unknown()).optional()]),
    ) as Record<
      (typeof MEASUREMENT_COLLECTIONS)[number],
      z.ZodOptional<z.ZodArray<z.ZodUnknown>>
    >,
  )
  .strict();
export type ExportMeasurements = z.infer<typeof exportMeasurementsSchema>;

/** The export's collections under the names a snapshot stores them by. */
export const measurementSetsOf = (
  measurements: ExportMeasurements,
): VitronicMeasurementSets =>
  Object.fromEntries(
    MEASUREMENT_COLLECTIONS.flatMap((name) =>
      measurements[name] ? [[COLLECTION_TO_SCOPE[name], measurements[name]]] : [],
    ),
  );

const baseName = (path: string) => (path.split("/").pop() ?? "").toLowerCase();

/** The two entries the import may open; the person's record never is. */
const isReadable = (path: string): boolean => {
  const name = baseName(path);
  return (
    name.endsWith(".json") &&
    !name.includes("proband") &&
    (name.includes("viatar") || name.includes("measure"))
  );
};

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

export class ExportReadError extends Error {
  constructor(message: "unreadable" | "no-scan" | "no-measurements") {
    super(message);
    this.name = "ExportReadError";
  }
}

/**
 * Reads one export zip: the scan's ids and time, and its measurements. Only the
 * scan record's ids and time are kept from it, whatever else it holds.
 */
export const readExportZip = (
  zip: Uint8Array,
): Readonly<{ scan: ExportScan; measurements: ExportMeasurements }> => {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zip, { filter: (file) => isReadable(file.name) });
  } catch {
    throw new ExportReadError("unreadable");
  }
  let scan: ExportScan | null = null;
  let measurements: ExportMeasurements | null = null;
  for (const [path, bytes] of Object.entries(entries)) {
    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    } catch {
      continue;
    }
    const row = record(value);
    if (!row) continue;
    if (baseName(path).includes("viatar")) {
      const meta = record(row.meta);
      const parsed = exportScanSchema.safeParse({
        viatar_id: row.viatar_id,
        proband_id: row.proband_id,
        ...(typeof meta?.crtime === "string" ? { crtime: meta.crtime } : {}),
      });
      if (parsed.success) scan = parsed.data;
    } else {
      const picked = Object.fromEntries(
        MEASUREMENT_COLLECTIONS.flatMap((name) =>
          Array.isArray(row[name]) ? [[name, row[name]]] : [],
        ),
      );
      if (Object.keys(picked).length > 0) {
        measurements = exportMeasurementsSchema.parse(picked);
      }
    }
  }
  if (!scan) throw new ExportReadError("no-scan");
  if (!measurements) throw new ExportReadError("no-measurements");
  return { scan, measurements };
};

const stem = (name: string) => name.replace(/\.[^.]+$/, "");

/**
 * Pairs each export zip with the mesh of the same name (`01_Scan.zip` with
 * `01_Scan.glb`). A zip without its mesh, or a mesh without its zip, is listed
 * as unpaired, never guessed at.
 */
export const pairExportFiles = <F extends Readonly<{ name: string }>>(
  files: readonly F[],
): Readonly<{ pairs: readonly { zip: F; glb: F }[]; unpaired: readonly F[] }> => {
  const zips = files.filter(({ name }) => name.toLowerCase().endsWith(".zip"));
  const glbs = files.filter(({ name }) => name.toLowerCase().endsWith(".glb"));
  const pairs = zips.flatMap((zip) => {
    const glb = glbs.find(({ name }) => stem(name) === stem(zip.name));
    return glb ? [{ zip, glb }] : [];
  });
  const paired = new Set(pairs.flatMap(({ zip, glb }) => [zip, glb]));
  return {
    pairs: pairs.sort((a, b) => a.zip.name.localeCompare(b.zip.name)),
    unpaired: [...zips, ...glbs].filter((file) => !paired.has(file)),
  };
};

/**
 * Whether an export may go into a subject: a subject with a scanner key takes
 * only exports carrying that key; one made from files, with no key, takes any,
 * as the files route does.
 */
export const exportFitsSubject = (
  subjectProbandId: number | null,
  exportProbandId: number | null | undefined,
): boolean => subjectProbandId == null || subjectProbandId === exportProbandId;

/** The GLB binary header: "glTF" in its first four bytes. */
export const isGlb = (bytes: Uint8Array): boolean =>
  bytes.length >= 12 &&
  bytes[0] === 0x67 &&
  bytes[1] === 0x6c &&
  bytes[2] === 0x54 &&
  bytes[3] === 0x46;
