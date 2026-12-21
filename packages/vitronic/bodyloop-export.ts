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

/*
 * The export's measurement rows. They carry the same values as the scanner's
 * API, but name each row's key `path` where the API says `height_path`,
 * `distance_path` and so on, and a marker's `path` where it says `marker_path`.
 * Rows are checked here, so a malformed export is refused, and renamed by
 * `measurementSetsOf` to the API's names, which the summary and geometry read.
 */
const label = z.string().max(200).optional();
const point = z.tuple([z.number(), z.number(), z.number()]);
const exportMarker = z.object({
  path: z.string().min(1).max(200),
  label,
  position: point,
  normal: point.nullable().optional(),
  marker_type: z.string().max(64).optional(),
});
type ExportMarker = z.infer<typeof exportMarker>;
const details = z.record(z.string(), z.union([exportMarker, z.array(exportMarker)]));
const numbers = z.record(z.string(), z.number());
const row = { path: z.string().min(1).max(200), label, details: details.optional() };

const EXPORT_ROWS = {
  heights: z.object({ ...row, height: z.number() }),
  distances: z.object({ ...row, distances: numbers }),
  angles: z.object({ ...row, angles: numbers }),
  crosssections: z.object({
    ...row,
    circumferences: numbers,
    areas: numbers.optional(),
    contours: z.unknown().optional(),
  }),
  axes: z.object(row),
  markers: exportMarker,
  properties: z.object({
    path: z.string().min(1).max(200),
    label,
    value: z.union([z.number(), z.string(), z.boolean(), z.null()]),
  }),
} as const satisfies Record<(typeof MEASUREMENT_COLLECTIONS)[number], z.ZodType>;

/** The measurement collections, as the export names them; nothing else. */
export const exportMeasurementsSchema = z
  .object({
    heights: z.array(EXPORT_ROWS.heights).optional(),
    distances: z.array(EXPORT_ROWS.distances).optional(),
    angles: z.array(EXPORT_ROWS.angles).optional(),
    crosssections: z.array(EXPORT_ROWS.crosssections).optional(),
    axes: z.array(EXPORT_ROWS.axes).optional(),
    markers: z.array(EXPORT_ROWS.markers).optional(),
    properties: z.array(EXPORT_ROWS.properties).optional(),
  })
  .strict();
export type ExportMeasurements = z.infer<typeof exportMeasurementsSchema>;

/** A marker under the API's names. */
const apiMarker = ({ path, normal, ...rest }: ExportMarker) => ({
  ...rest,
  marker_path: path,
  normal: normal ?? null,
});

const apiDetails = (value: z.infer<typeof details> | undefined) =>
  value === undefined
    ? undefined
    : Object.fromEntries(
        Object.entries(value).map(([key, one]) => [
          key,
          Array.isArray(one) ? one.map(apiMarker) : apiMarker(one),
        ]),
      );

/** The marker a row is measured at, as the API names it on the row itself. */
const atMarker = (value: z.infer<typeof details> | undefined) => {
  const at = value?.at_marker;
  return at && !Array.isArray(at) ? { at_marker: at.path } : {};
};

/** One export row under the API's names: `path` becomes `<kind>_path`. */
const apiRow =
  (pathKey: string) =>
  <R extends { path: string; details?: z.infer<typeof details> }>({
    path,
    details: rowDetails,
    ...rest
  }: R) => ({
    ...rest,
    [pathKey]: path,
    ...atMarker(rowDetails),
    ...(rowDetails === undefined ? {} : { details: apiDetails(rowDetails) }),
  });

/** The export's collections under the names a snapshot stores them by. */
export const measurementSetsOf = (
  measurements: ExportMeasurements,
): VitronicMeasurementSets => {
  const rows = (pathKey: string, list: readonly { path: string }[] | undefined) =>
    list?.map(apiRow(pathKey));
  const sets: Record<string, unknown> = {
    [COLLECTION_TO_SCOPE.heights]: rows("height_path", measurements.heights),
    [COLLECTION_TO_SCOPE.distances]: rows("distance_path", measurements.distances),
    [COLLECTION_TO_SCOPE.angles]: rows("angle_path", measurements.angles),
    [COLLECTION_TO_SCOPE.crosssections]: rows(
      "crosssection_path",
      measurements.crosssections,
    ),
    [COLLECTION_TO_SCOPE.axes]: rows("axis_path", measurements.axes),
    [COLLECTION_TO_SCOPE.markers]: measurements.markers?.map(apiMarker),
    [COLLECTION_TO_SCOPE.properties]: measurements.properties?.map(
      ({ path, ...rest }) => ({ ...rest, property_path: path }),
    ),
  };
  return Object.fromEntries(
    Object.entries(sets).filter(([, value]) => value !== undefined),
  ) as VitronicMeasurementSets;
};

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
  constructor(message: "unreadable" | "no-scan" | "no-measurements" | "malformed") {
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
        const parsed = exportMeasurementsSchema.safeParse(picked);
        if (!parsed.success) throw new ExportReadError("malformed");
        measurements = parsed.data;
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
