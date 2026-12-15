/**
 * The report `fit_skeleton.py` writes (the s0859 skeleton placed with HRA
 * female), read back by the wrapper. Pure.
 */
export type SkeletonReportRow = Readonly<{
  part: string;
  distanceCm: number;
  offsetCm: readonly number[];
}>;

export type SkeletonReport = Readonly<{
  skeletonSha256: string;
  scale: number;
  shiftM: readonly number[];
  rmsCm: number;
  landmarks: readonly SkeletonReportRow[];
  notFitted: readonly SkeletonReportRow[];
  /** The sideways-only ribcage stretch (Peter, 16 Dec 2026), when it is on. */
  lateral?: Readonly<{
    factor: number;
    before: Readonly<{ outsideShare: number; p99Mm: number }>;
    after: Readonly<{ outsideShare: number; p99Mm: number }>;
  }> | null;
  fitted: Readonly<{
    heightScale: number;
    trunkShiftM: readonly number[];
    offsetM: readonly number[];
    againstBlenderFit?: Readonly<{ trunkBonesMm: Readonly<Record<string, number>> }>;
  }>;
  bones: number;
  triangles: number;
}>;

const isNumbers = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((item) => typeof item === "number");

const isRow = (value: unknown): value is SkeletonReportRow => {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.part === "string" &&
    typeof row.distanceCm === "number" &&
    isNumbers(row.offsetCm)
  );
};

const isRows = (value: unknown): value is SkeletonReportRow[] =>
  Array.isArray(value) && value.every(isRow);

/** The report, or null when the JSON is not one this script understands. */
export const parseSkeletonReport = (text: string): SkeletonReport | null => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const report = value as Record<string, unknown>;
  const fitted = report.fitted as Record<string, unknown> | undefined;
  const ok =
    typeof report.skeletonSha256 === "string" &&
    typeof report.scale === "number" &&
    isNumbers(report.shiftM) &&
    typeof report.rmsCm === "number" &&
    isRows(report.landmarks) &&
    isRows(report.notFitted) &&
    typeof report.bones === "number" &&
    typeof report.triangles === "number" &&
    !!fitted &&
    typeof fitted.heightScale === "number" &&
    isNumbers(fitted.trunkShiftM) &&
    isNumbers(fitted.offsetM);
  return ok ? (report as unknown as SkeletonReport) : null;
};
