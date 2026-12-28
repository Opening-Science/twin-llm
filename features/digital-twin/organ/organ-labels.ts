import { type OrganPagePart } from "./organ-page";

/**
 * The names on an organ's picture (redesign step 4, #1336): a dot on each part
 * the picture draws, a thin line from it to the side of the picture, and the
 * part's name there. As drawn on 24 Dec, the organ itself is named on the left
 * and what lies in or on it on the right.
 */
export type LabelSide = "left" | "right";

/** One name to put on the picture. */
export type OrganLabel = Readonly<{
  /** The part's group, which is also the id of its dot. */
  id: string;
  text: string;
  side: LabelSide;
  /** The part's own page; null for the organ the page is already about. */
  href: string | null;
}>;

/** A name for every part the page lists: the organ first, on the left. */
export const organLabels = (parts: readonly OrganPagePart[]): readonly OrganLabel[] =>
  parts.map((part, index) => ({
    id: part.group,
    text: part.label,
    side: index === 0 ? "left" : "right",
    href: part.href,
  }));

type Spot = Readonly<{ x: number; y: number }>;

/** Where a part's dot is on the picture, in CSS pixels from its top left. */
export type LabelDot = Spot & Readonly<{ id: string }>;

/** The dots the camera sees now, and the size of the picture they are measured on. */
export type LabelScreen = Readonly<{
  dots: readonly LabelDot[];
  width: number;
  height: number;
}>;

export type PlacedLabel = OrganLabel &
  Readonly<{
    /** On the part. */
    dot: Spot;
    /** Where the line ends and the name begins. */
    end: Spot;
  }>;

/** The least height between two names on one side, so they never overlap. */
export const LABEL_ROW_PX = 26;
/** The room kept free between a name and the edge of the picture. */
export const LABEL_EDGE_PX = 16;
/** The room a name may take; on a narrow picture three tenths of its width. */
export const LABEL_COLUMN_PX = 136;
const LABEL_COLUMN_SHARE = 0.3;

/**
 * Heights for one side's names: each as near its dot as it can be, at least a
 * row apart, and all inside the picture where they fit. `wanted` is ascending.
 */
const spread = (wanted: readonly number[], top: number, bottom: number): number[] => {
  const down = wanted.reduce<number[]>((placed, y, index) => {
    const least = index === 0 ? top : placed[index - 1]! + LABEL_ROW_PX;
    return [...placed, Math.max(y, least)];
  }, []);
  // Pushed past the bottom: move back up, the lowest first.
  return down.reduceRight<number[]>((placed, y, index) => {
    const most = index === down.length - 1 ? bottom : placed[0]! - LABEL_ROW_PX;
    return [Math.min(y, most), ...placed];
  }, []);
};

/**
 * Where every name goes. A name sits level with its dot, so its line is
 * horizontal as in the drawing; only where two dots are closer than a row do
 * the names move apart and the lines slant. A label whose part the camera does
 * not see (no dot) is left out.
 */
export const placeLabels = (
  labels: readonly OrganLabel[],
  screen: LabelScreen,
): readonly PlacedLabel[] => {
  const column = Math.min(LABEL_COLUMN_PX, screen.width * LABEL_COLUMN_SHARE);
  const ends: Readonly<Record<LabelSide, number>> = {
    left: LABEL_EDGE_PX + column,
    right: screen.width - LABEL_EDGE_PX - column,
  };
  const top = LABEL_EDGE_PX + LABEL_ROW_PX / 2;
  const bottom = Math.max(top, screen.height - LABEL_EDGE_PX - LABEL_ROW_PX / 2);
  return (["left", "right"] as const).flatMap((side) => {
    const seen = labels
      .flatMap((label) => {
        const dot = screen.dots.find((row) => row.id === label.id);
        return label.side === side && dot ? [{ label, dot }] : [];
      })
      .sort((a, b) => a.dot.y - b.dot.y);
    const heights = spread(
      seen.map(({ dot }) => dot.y),
      top,
      bottom,
    );
    return seen.map(({ label, dot }, index) => ({
      ...label,
      dot: { x: dot.x, y: dot.y },
      end: { x: ends[side], y: heights[index]! },
    }));
  });
};
