import {
  isAbsent,
  isCutOff,
  OUTLINES_FILE,
  type ScanManifest,
  type ScanOrgan,
  type ScanOutlines,
} from "./manifest";

/** An organ page's organ: the atlas's key for it, and one of a pair when the page is about a side. */
export type PageOrgan = Readonly<{ key: string; side: "left" | "right" | null }>;

/** One open scan, and which of its organs the page is about. */
export type OrganOnScan = Readonly<{ manifest: ScanManifest; keys: readonly string[] }>;

/**
 * This scan's organs for a page: "right-kidney" is the scan's "kidney_right", and the page
 * of both kidneys has both. An organ the scan does not have is left out, so an empty list
 * means that this scan cannot show the page's organ.
 */
export const organsForPage = (
  organs: readonly ScanOrgan[],
  page: PageOrgan,
): readonly ScanOrgan[] => {
  const sides = page.side === null ? (["right", "left"] as const) : [page.side];
  const wanted = [page.key, ...sides.map((side) => `${page.key}_${side}`)];
  return wanted.flatMap((key) =>
    organs.filter((organ) => organ.key === key && !isAbsent(organ)),
  );
};

/**
 * The scan an organ's page shows: the one with the most of the organ whole in it, the first
 * of equals. Null when none shows the organ, and then the page offers no scan at all.
 *
 * Only what the picture needs goes to the browser: the checksum of each slice stays with
 * the file route, which checks it.
 */
export const scanForPage = (
  scans: readonly ScanManifest[],
  page: PageOrgan,
): OrganOnScan | null => {
  const rated = scans
    .map((manifest) => ({ manifest, organs: organsForPage(manifest.organs, page) }))
    .filter(({ organs }) => organs.length > 0)
    .map((one) => ({ ...one, whole: one.organs.filter((o) => !isCutOff(o)).length }))
    .sort((a, b) => b.whole - a.whole || b.organs.length - a.organs.length);
  const best = rated[0];
  if (best === undefined) return null;
  const outlines = best.manifest.files[OUTLINES_FILE];
  return {
    manifest: {
      ...best.manifest,
      organs: [...best.organs],
      files: outlines === undefined ? {} : { [OUTLINES_FILE]: outlines },
    },
    keys: best.organs.map((organ) => organ.key),
  };
};

/** The outlines of these organs alone, so the picture draws no organ the page is not about. */
export const outlinesOf = (
  outlines: ScanOutlines | null,
  keys: readonly string[],
): ScanOutlines | null => {
  if (outlines === null) return null;
  const only = (plane: ScanOutlines[keyof ScanOutlines]) =>
    Object.fromEntries(
      Object.entries(plane ?? {}).map(([slice, organs]) => [
        slice,
        Object.fromEntries(Object.entries(organs).filter(([key]) => keys.includes(key))),
      ]),
    );
  return { axial: only(outlines.axial), coronal: only(outlines.coronal) };
};
