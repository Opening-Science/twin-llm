import { z } from "zod";

/**
 * The prepared open-data scan the scan viewer reads (format "scan-viewer/1").
 *
 * One folder per scan, made by the segmentation sandbox from an open dataset
 * (TotalSegmentator, CC BY 4.0), never from a real person's scan:
 *
 * - `manifest.json`: this shape;
 * - one lossless WebP per shown slice and plane, already windowed to one fixed
 *   grey range (`window`), about every 5 mm, so it is a prepared picture, not
 *   the original scan;
 * - `outlines.json`: closed polygons per plane, slice and organ, in image pixels
 *   (origin top-left, x right, y down).
 *
 * Organ volumes come from the full-resolution outlines, not from the shown
 * slices. Every file is listed in `files` with its SHA-256, and only listed
 * files are ever served.
 */

export const SCAN_FORMAT = "scan-viewer/1";

/** The planes the viewer shows. Axial: front of the body at the top; coronal: head at the top. */
export const PLANES = ["axial", "coronal"] as const;
export type Plane = (typeof PLANES)[number];

/** A scan folder's name: lower-case letters, digits and dashes. */
export const SCAN_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** A file inside a scan folder: one optional sub-folder, plain names, no dot-dot. */
const FILE_PATH = /^(?:[a-z0-9][a-z0-9_-]{0,63}\/)?[a-z0-9][a-z0-9_.-]{0,95}$/;
const SLICE_PATTERN = /^([a-z0-9][a-z0-9_-]{0,63}\/[a-z0-9_-]*)%0([1-9])d\.webp$/;
const SHA256 = /^[0-9a-f]{64}$/;
const COLOUR = /^#[0-9a-fA-F]{6}$/;

export const OUTLINES_FILE = "outlines.json";

const positive = z.number().finite().positive();
const triple = z.tuple([positive, positive, positive]);

export const isFilePath = (path: string): boolean =>
  FILE_PATH.test(path) && !path.split("/").some((part) => part === "." || part === "..");

const planeSchema = z.object({
  count: z.number().int().min(1).max(400),
  step_mm: positive,
  width_px: z.number().int().min(1).max(4096),
  height_px: z.number().int().min(1).max(4096),
  pixel_mm: z.tuple([positive, positive]),
  file: z.string().regex(SLICE_PATTERN, "file must look like axial/%03d.webp"),
  orientation: z.literal("radiological"),
});

export type ScanPlane = z.infer<typeof planeSchema>;

const organSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,47}$/),
  label: z.string().min(1).max(60),
  colour: z.string().regex(COLOUR),
  /** Null when the organ is cut off by an edge of the scan: no size is given then. */
  volume_ml: z.number().finite().nonnegative().nullable(),
  /** False when the organ is not in this scan at all (no voxels). */
  in_scan: z.boolean().optional(),
  whole_in_scan: z.boolean().optional(),
  /** The scan's faces the organ touches, by the person's sides; empty when whole. */
  cut_off: z
    .array(z.enum(["right", "left", "back", "front", "bottom", "top"]))
    .max(6)
    .optional(),
  voxels: z.number().int().nonnegative().optional(),
  outline_source: z.enum(["dataset", "model"]),
  model: z
    .object({
      name: z.string().min(1).max(120),
      commit: z.string().min(1).max(80).optional(),
      dice_val: z.number().min(0).max(1).optional(),
    })
    .nullable()
    .optional(),
  twin_organ: z.string().min(1).max(60).nullable().optional(),
});

export type ScanOrgan = z.infer<typeof organSchema>;

/** An organ with no voxels in this scan: shown as not in it, never as 0 ml or cut off. */
export const isAbsent = (organ: ScanOrgan): boolean => organ.in_scan === false;

/** An organ that touches an edge of the scan is not measured, whatever the volume says. */
export const isCutOff = (organ: ScanOrgan): boolean =>
  organ.whole_in_scan === false ||
  (organ.cut_off?.length ?? 0) > 0 ||
  organ.volume_ml === null;

/** The one organ measured in a scan, when it is exactly one; null otherwise. */
export const onlyMeasured = (organs: readonly ScanOrgan[]): ScanOrgan | null => {
  const measured = organs.filter((organ) => !isAbsent(organ) && !isCutOff(organ));
  return measured.length === 1 ? (measured[0] ?? null) : null;
};

/** That organ's name, for the scan's row in View ("heart only"). */
export const onlyOrgan = (scan: Readonly<{ organs: readonly ScanOrgan[] }>) =>
  onlyMeasured(scan.organs)?.label ?? null;

export const manifestSchema = z
  .object({
    format: z.literal(SCAN_FORMAT),
    id: z.string().regex(SCAN_ID),
    /** The page's title for this scan, e.g. "Abdominal scan"; the page says "Scans" without it. */
    title: z.string().min(1).max(60).optional(),
    source: z.object({
      dataset: z.string().min(1).max(120),
      subject: z.string().min(1).max(40),
      licence: z.string().min(1).max(40),
      /** The short credit line, e.g. "TotalSegmentator dataset, Wasserthal and others". */
      attribution: z.string().min(1).max(160),
      /** The paper to cite, shown small under the credit. */
      citation: z.string().min(1).max(400).optional(),
      url: z.string().url().optional(),
    }),
    voxel_mm: triple,
    shape: z.tuple([
      z.number().int().min(1),
      z.number().int().min(1),
      z.number().int().min(1),
    ]),
    window: z.object({ centre: z.number().finite(), width: positive }),
    planes: z
      .object({ axial: planeSchema.optional(), coronal: planeSchema.optional() })
      .refine((planes) => planes.axial !== undefined || planes.coronal !== undefined, {
        message: "a scan needs at least one plane",
      }),
    organs: z.array(organSchema).max(40),
    files: z.record(z.string(), z.string().regex(SHA256)),
  })
  .superRefine((manifest, ctx) => {
    for (const path of Object.keys(manifest.files)) {
      if (!isFilePath(path) || path === "manifest.json") {
        ctx.addIssue({
          code: "custom",
          message: `not a file the viewer serves: ${path}`,
        });
      }
    }
    const keys = new Set<string>();
    for (const organ of manifest.organs) {
      if (keys.has(organ.key)) {
        ctx.addIssue({ code: "custom", message: `organ listed twice: ${organ.key}` });
      }
      keys.add(organ.key);
    }
    for (const plane of PLANES) {
      const info = manifest.planes[plane];
      if (!info) continue;
      for (let i = 0; i < info.count; i += 1) {
        const path = sliceFile(info, i);
        if (!(path in manifest.files)) {
          ctx.addIssue({ code: "custom", message: `slice not listed in files: ${path}` });
          return;
        }
      }
    }
  });

export type ScanManifest = z.infer<typeof manifestSchema>;

/**
 * The scan as a page needs it to draw: without the checksum of each slice, which only the
 * file route reads, so a page that offers every scan stays small.
 */
export const pictureOf = (manifest: ScanManifest): ScanManifest => ({
  ...manifest,
  files: Object.fromEntries(
    Object.entries(manifest.files).filter(([path]) => path === OUTLINES_FILE),
  ),
});

/** The file name of slice `index` (0 = lowest for axial, backmost for coronal). */
export const sliceFile = (plane: Pick<ScanPlane, "file">, index: number): string => {
  const match = SLICE_PATTERN.exec(plane.file);
  if (!match) throw new Error("slice pattern was not checked");
  const [, stem, width] = match;
  return `${stem}${String(index).padStart(Number(width), "0")}.webp`;
};

export const shownPlanes = (manifest: ScanManifest): readonly Plane[] =>
  PLANES.filter((plane) => manifest.planes[plane] !== undefined);

export type ManifestResult =
  | Readonly<{ ok: true; manifest: ScanManifest }>
  | Readonly<{ ok: false; reason: string }>;

export const parseManifest = (value: unknown): ManifestResult => {
  const parsed = manifestSchema.safeParse(value);
  if (parsed.success) return { ok: true, manifest: parsed.data };
  const first = parsed.error.issues[0];
  const where = first?.path.length ? `${first.path.join(".")}: ` : "";
  return {
    ok: false,
    reason: `${where}${first?.message ?? "not a scan-viewer/1 manifest"}`,
  };
};

// --- Outlines -------------------------------------------------------------

const point = z.tuple([z.number().finite(), z.number().finite()]);
const polygon = z.array(point).min(3);
const sliceOutlines = z.record(z.string(), z.array(polygon));
const planeOutlines = z.record(z.string().regex(/^\d{1,3}$/), sliceOutlines);

export const outlinesSchema = z.object({
  axial: planeOutlines.optional(),
  coronal: planeOutlines.optional(),
});

export type ScanOutlines = z.infer<typeof outlinesSchema>;
export type Polygon = z.infer<typeof polygon>;

/** One slice's outlines by organ key; empty when nothing is outlined there. */
export const outlinesAt = (
  outlines: ScanOutlines | null,
  plane: Plane,
  index: number,
): Readonly<Record<string, readonly Polygon[]>> =>
  outlines?.[plane]?.[String(index)] ?? {};

/** A polygon's area in square pixels (shoelace). */
export const polygonArea = (poly: Polygon): number => {
  let twice = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const [x1, y1] = poly[i] ?? [0, 0];
    const [x2, y2] = poly[(i + 1) % poly.length] ?? [0, 0];
    twice += x1 * y2 - x2 * y1;
  }
  return Math.abs(twice) / 2;
};

/** An SVG `points` value for a polygon. */
export const polygonPoints = (poly: Polygon): string =>
  poly.map(([x, y]) => `${round(x)},${round(y)}`).join(" ");

const round = (n: number): number => Math.round(n * 10) / 10;

/** "1,721 ml", whole millilitres. */
export const formatVolume = (ml: number): string =>
  `${new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 }).format(Math.round(ml))} ml`;
