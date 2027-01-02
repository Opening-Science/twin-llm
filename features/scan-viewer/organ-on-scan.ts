import {
  isAbsent,
  isCutOff,
  OUTLINES_FILE,
  type Plane,
  PLANES,
  type ScanManifest,
  type ScanOrgan,
  type ScanOutlines,
} from "./manifest";
import { biggestSlice, partlyShown } from "./scan-view-state";

/** An organ page's organ: the atlas's key for it, and one of a pair when the page is about a side. */
export type PageOrgan = Readonly<{ key: string; side: "left" | "right" | null }>;

/** An open scan with what is outlined in its pictures; null when that cannot be read. */
export type OutlinedScan = Readonly<{
  manifest: ScanManifest;
  outlines: ScanOutlines | null;
}>;

/** One open scan for an organ's page, its organs cut down to the ones the page is about. */
export type OrganOnScan = Readonly<{
  manifest: ScanManifest;
  /** Organs whose pictures show a part of them only. */
  partly: readonly string[];
}>;

/**
 * This scan's organs for a page: "right-kidney" is the scan's "kidney_right", and the page
 * of both kidneys has both, the right one first as it stands in the picture.
 *
 * The atlas writes its keys as one word, so "urinarybladder" is the scan's
 * "urinary_bladder". A scan that outlines an organ in pieces ("lung_upper_lobe_right") does
 * not match the page of the whole: that organ gets no scan here until the pieces are put
 * together.
 */
export const organsForPage = (
  organs: readonly ScanOrgan[],
  page: PageOrgan,
): readonly ScanOrgan[] => {
  const sides = page.side === null ? (["right", "left"] as const) : [page.side];
  const wanted = [page.key, ...sides.map((side) => `${page.key}${side}`)];
  return wanted.flatMap((key) =>
    organs.filter((organ) => organ.key.replaceAll("_", "") === key),
  );
};

/** Whether any picture of the scan has an outline of this organ. */
const isPictured = (outlines: ScanOutlines, key: string): boolean =>
  PLANES.some((plane) => biggestSlice(outlines, plane, key) !== null);

/**
 * The scan an organ's page shows: the one whose pictures show the most of the organ whole,
 * the first of equals. Sizes come from the full scan while the pictures may cover less of
 * the body, so an organ can have a size and no picture: only an outline in the pictures
 * counts. Null when no scan shows the organ, and then the page offers no scan at all.
 *
 * Only what the page needs goes to the browser: the checksum of each slice stays with the
 * file route, which checks it.
 */
export const scanForPage = (
  scans: readonly OutlinedScan[],
  page: PageOrgan,
): OrganOnScan | null => {
  const rated = scans
    .flatMap(({ manifest, outlines }) => {
      if (outlines === null) return [];
      const organs = organsForPage(manifest.organs, page);
      const shown = organs.filter((organ) => isPictured(outlines, organ.key));
      if (shown.length === 0) return [];
      const edge = partlyShown(outlines, manifest.planes.axial?.count);
      const whole = shown.filter((organ) => !isCutOff(organ) && !edge.has(organ.key));
      return [{ manifest, organs, shown, edge, whole: whole.length }];
    })
    .sort((a, b) => b.whole - a.whole || b.shown.length - a.shown.length);
  const best = rated[0];
  if (best === undefined) return null;
  const outlines = best.manifest.files[OUTLINES_FILE];
  return {
    manifest: {
      ...best.manifest,
      // One of a pair that is not in the scan stays, so the page can say so.
      organs: best.organs.filter(
        (organ) => best.shown.includes(organ) || isAbsent(organ),
      ),
      files: outlines === undefined ? {} : { [OUTLINES_FILE]: outlines },
    },
    partly: best.shown.flatMap(({ key }) => (best.edge.has(key) ? [key] : [])),
  };
};

/** The outlines of these organs alone, so the picture draws no organ the page is not about. */
export const outlinesOf = (
  outlines: ScanOutlines | null,
  keys: readonly string[],
): ScanOutlines | null => {
  if (outlines === null) return null;
  const only = (plane: ScanOutlines[Plane]) =>
    Object.fromEntries(
      Object.entries(plane ?? {}).map(([slice, organs]) => [
        slice,
        Object.fromEntries(Object.entries(organs).filter(([key]) => keys.includes(key))),
      ]),
    );
  return { axial: only(outlines.axial), coronal: only(outlines.coronal) };
};

/** The slices the reader has chosen, one for each direction they chose one in. */
export type ChosenSlices = Readonly<Partial<Record<Plane, number>>>;

/**
 * The slice to show in each direction: the reader's own once they have chosen one, until
 * then the one where the organ is largest. So a change of direction never opens on a slice
 * without the organ, and outlines that arrive late never take a chosen slice away.
 */
export const slicesShown = (
  chosen: ChosenSlices,
  outlines: ScanOutlines | null,
  key: string | null,
  middle: Readonly<Record<Plane, number>>,
): Readonly<Record<Plane, number>> => {
  const shown = (plane: Plane): number =>
    chosen[plane] ??
    (outlines === null || key === null ? null : biggestSlice(outlines, plane, key)) ??
    middle[plane];
  return { axial: shown("axial"), coronal: shown("coronal") };
};
