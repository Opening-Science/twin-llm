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
/** What each further line of a long name adds, such as a gyrus's. */
export const LABEL_LINE_PX = 18;
/** From the end of a name's line to the picture's edge, the part that is not for letters. */
const LABEL_MARGIN_PX = 14;
/** A letter of a name is about this wide; on the wide side, so a name never gets too little room. */
const LETTER_PX = 7.6;
/** The room kept free between a name and the edge of the picture. */
export const LABEL_EDGE_PX = 16;
/** The room a name may take; on a narrow picture three tenths of its width. */
export const LABEL_COLUMN_PX = 136;
const LABEL_COLUMN_SHARE = 0.3;

/**
 * The height a name takes: a row, and more for each further line it breaks into
 * between the end of its line and the picture's edge.
 */
export const labelRoom = (text: string, width: number): number => {
  const letters = Math.max(1, Math.floor((width - LABEL_MARGIN_PX) / LETTER_PX));
  const { lines } = text.split(" ").reduce(
    (at, word) => {
      const used = at.used === 0 ? word.length : at.used + 1 + word.length;
      return used <= letters || at.used === 0
        ? { lines: at.lines, used }
        : { lines: at.lines + 1, used: word.length };
    },
    { lines: 1, used: 0 },
  );
  return LABEL_ROW_PX + (lines - 1) * LABEL_LINE_PX;
};

/**
 * Heights for one side's names: each as near its dot as it can be, with the room
 * it takes, and all inside the picture where they fit. `wanted` is ascending.
 */
const spread = (
  wanted: readonly number[],
  rooms: readonly number[],
  height: number,
): number[] => {
  /** Between the middles of a name and the one above it. */
  const apart = (index: number): number => (rooms[index - 1]! + rooms[index]!) / 2;
  const top = LABEL_EDGE_PX + (rooms[0] ?? 0) / 2;
  const bottom = Math.max(top, height - LABEL_EDGE_PX - (rooms.at(-1) ?? 0) / 2);
  const down = wanted.reduce<number[]>((placed, y, index) => {
    const least = index === 0 ? top : placed[index - 1]! + apart(index);
    return [...placed, Math.max(y, least)];
  }, []);
  // Pushed past the bottom: move back up, the lowest first.
  return down.reduceRight<number[]>((placed, y, index) => {
    const most = index === down.length - 1 ? bottom : placed[0]! - apart(index + 1);
    return [Math.min(y, most), ...placed];
  }, []);
};

/** A line is at least this long, so a name never sits on its own dot. */
export const LABEL_LINE_MIN_PX = 20;
/** What a short name needs between the end of its line and the picture's edge. */
export const LABEL_NAME_MIN_PX = 56;

/**
 * Where a name's line ends: at its column, or further out where the organ
 * reaches into the column (a wide heart), so the line keeps its least length;
 * never so far out that a short name has no room.
 */
const lineEnd = (side: LabelSide, column: number, dotX: number, width: number): number =>
  side === "left"
    ? Math.max(
        LABEL_EDGE_PX + LABEL_NAME_MIN_PX,
        Math.min(LABEL_EDGE_PX + column, dotX - LABEL_LINE_MIN_PX),
      )
    : Math.min(
        width - LABEL_EDGE_PX - LABEL_NAME_MIN_PX,
        Math.max(width - LABEL_EDGE_PX - column, dotX + LABEL_LINE_MIN_PX),
      );

/**
 * Numbered dots moved apart where two lie closer than `least`, each by half
 * of what is missing, away from the other; a few rounds settle a cluster.
 * Two on the very same point part sideways.
 */
export const spreadDots = (
  dots: readonly LabelDot[],
  least: number,
): readonly LabelDot[] => {
  const moved = dots.map((dot) => ({ ...dot }));
  for (let round = 0; round < 6; round += 1) {
    for (let a = 0; a < moved.length; a += 1) {
      for (let b = a + 1; b < moved.length; b += 1) {
        const one = moved[a]!;
        const other = moved[b]!;
        const dx = other.x - one.x;
        const dy = other.y - one.y;
        const apart = Math.hypot(dx, dy);
        if (apart >= least) continue;
        const push = (least - apart) / 2;
        const [ux, uy] = apart === 0 ? [1, 0] : [dx / apart, dy / apart];
        moved[a] = { ...one, x: one.x - ux * push, y: one.y - uy * push };
        moved[b] = { ...other, x: other.x + ux * push, y: other.y + uy * push };
      }
    }
  }
  return moved;
};

/**
 * Where every name goes. A name sits level with its dot, so its line is
 * horizontal as in the drawing; only where two dots are closer than their names
 * are high do the names move apart and the lines slant. A label whose part the camera does
 * not see (no dot) is left out.
 */
export const placeLabels = (
  labels: readonly OrganLabel[],
  screen: LabelScreen,
): readonly PlacedLabel[] => {
  const column = Math.min(LABEL_COLUMN_PX, screen.width * LABEL_COLUMN_SHARE);
  return (["left", "right"] as const).flatMap((side) => {
    const seen = labels
      .flatMap((label) => {
        const dot = screen.dots.find((row) => row.id === label.id);
        return label.side === side && dot ? [{ label, dot }] : [];
      })
      .sort((a, b) => a.dot.y - b.dot.y);
    const ends = seen.map(({ dot }) => lineEnd(side, column, dot.x, screen.width));
    const heights = spread(
      seen.map(({ dot }) => dot.y),
      seen.map(({ label }, index) =>
        labelRoom(
          label.text,
          side === "left" ? ends[index]! : screen.width - ends[index]!,
        ),
      ),
      screen.height,
    );
    return seen.map(({ label, dot }, index) => ({
      ...label,
      dot: { x: dot.x, y: dot.y },
      end: { x: ends[index]!, y: heights[index]! },
    }));
  });
};
