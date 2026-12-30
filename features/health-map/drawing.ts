import type { MapDot, MapLink } from "@/packages/health-map/shape";

import { labelLines, shortAmount } from "./map-screen-model";

export { shortAmount };

/**
 * The health map's drawings as geometry (docs/health-map.md). Two shapes:
 *
 * - The answer's drawing: the few dots one answer rests on, in a row, each
 *   label under its dot and each link's amount written on its line.
 * - The whole view: the dots on a ring, labels outside it, so no line runs
 *   through a label; each line carries its amount where there is room.
 *
 * Everything is in drawing units. The SVG scales as a whole, so what holds
 * here holds at every screen width; the tests check that no label touches a
 * line or another label.
 */

/** Font sizes and the dot's radius, in drawing units. */
export const LABEL_SIZE = 14;
export const AMOUNT_SIZE = 13;
export const DOT_R = 9;
const CHAR = 0.58;
const LINE_HEIGHT = 1.25;
const GAP = 6;

export type Box = Readonly<{ x: number; y: number; width: number; height: number }>;

export type DrawnText = Readonly<{
  lines: readonly string[];
  /** The text's anchor point and first baseline. */
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
  size: number;
  box: Box;
}>;

export type DrawnDot = Readonly<{ dot: MapDot; x: number; y: number; label: DrawnText }>;

export type DrawnLink = Readonly<{
  link: MapLink;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** The amount written on the line, or null when it has none or no room. */
  amount: DrawnText | null;
  /**
   * An arrow at the `to` end, for measured links only: there `from` is the
   * condition and `to` what was measured, so the arrow reads "seen
   * with", never "causes". Research links join a thing and what it is known
   * by, with no such order, so they get none.
   */
  arrow: boolean;
}>;

/**
 * Whether a link is drawn with an arrow (see `DrawnLink.arrow`). A measurement
 * of a single day, such as one scan, compares nothing, so it has no condition
 * to point from and gets none.
 */
export const hasArrow = (link: Pick<MapLink, "kind" | "window">): boolean =>
  link.kind === "measured" &&
  (link.window === null || link.window.start !== link.window.end);

/** Ends the line at the edge of its `to` dot, so an arrowhead touches the dot. */
const endAtDot = (x1: number, y1: number, x2: number, y2: number, arrow: boolean) => {
  if (!arrow) return { x2, y2 };
  const length = Math.hypot(x2 - x1, y2 - y1) || 1;
  const back = DOT_R + 1;
  return { x2: x2 - ((x2 - x1) / length) * back, y2: y2 - ((y2 - y1) / length) * back };
};

export type Drawing = Readonly<{
  width: number;
  height: number;
  dots: readonly DrawnDot[];
  links: readonly DrawnLink[];
}>;

/** Only dots that some shown link touches: a dot with no line says nothing. */
export const linkedDots = (
  dots: readonly MapDot[],
  links: readonly MapLink[],
): MapDot[] =>
  dots.filter((dot) => links.some((link) => link.from === dot.id || link.to === dot.id));

const textWidth = (lines: readonly string[], size: number) =>
  Math.max(...lines.map((line) => line.length)) * CHAR * size;

/** Text laid out from its box's top-left corner. */
const textAt = (
  lines: readonly string[],
  size: number,
  left: number,
  top: number,
  anchor: DrawnText["anchor"],
): DrawnText => {
  const width = textWidth(lines, size);
  const height = lines.length * size * LINE_HEIGHT;
  const x =
    anchor === "start" ? left : anchor === "end" ? left + width : left + width / 2;
  return {
    lines,
    x,
    y: top + size * 0.95,
    anchor,
    size,
    box: { x: left, y: top, width, height },
  };
};

const shiftText = (text: DrawnText, dx: number, dy: number): DrawnText => ({
  ...text,
  x: text.x + dx,
  y: text.y + dy,
  box: { ...text.box, x: text.box.x + dx, y: text.box.y + dy },
});

export const boxesOverlap = (a: Box, b: Box, margin = 2): boolean =>
  a.x < b.x + b.width + margin &&
  b.x < a.x + a.width + margin &&
  a.y < b.y + b.height + margin &&
  b.y < a.y + a.height + margin;

/** Whether the segment from (x1, y1) to (x2, y2) passes through the box. */
export const segmentCrossesBox = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  box: Box,
): boolean => {
  // Liang–Barsky clipping: the segment crosses the box if any part survives.
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const edges: [number, number][] = [
    [-dx, x1 - box.x],
    [dx, box.x + box.width - x1],
    [-dy, y1 - box.y],
    [dy, box.y + box.height - y1],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
};

/** The arrowhead's length, as map-drawing.tsx draws it. */
export const ARROW = 9;

/** The box an arrowhead fills at the end of its line, or null when it has none. */
export const arrowBox = (
  line: Pick<DrawnLink, "x1" | "y1" | "x2" | "y2" | "arrow">,
): Box | null => {
  if (!line.arrow) return null;
  const length = Math.hypot(line.x2 - line.x1, line.y2 - line.y1) || 1;
  const cx = line.x2 - (((line.x2 - line.x1) / length) * ARROW) / 2;
  const cy = line.y2 - (((line.y2 - line.y1) / length) * ARROW) / 2;
  return { x: cx - ARROW / 2, y: cy - ARROW / 2, width: ARROW, height: ARROW };
};

/** Every place a label touches a line it does not belong to, an arrowhead or another label. */
export const clashes = (drawing: Drawing): string[] => {
  const texts = [
    ...drawing.dots.map((each) => ({
      id: `label ${each.dot.id}`,
      own: null,
      text: each.label,
    })),
    ...drawing.links.flatMap((each) =>
      each.amount === null
        ? []
        : [{ id: `amount ${each.link.id}`, own: each.link.id, text: each.amount }],
    ),
  ];
  const found: string[] = [];
  for (const { id, own, text } of texts) {
    for (const line of drawing.links) {
      if (line.link.id === own) continue;
      if (segmentCrossesBox(line.x1, line.y1, line.x2, line.y2, text.box)) {
        found.push(`${id} crosses line ${line.link.id}`);
      }
    }
    for (const line of drawing.links) {
      const head = arrowBox(line);
      if (head !== null && boxesOverlap(text.box, head, 3)) {
        found.push(`${id} touches the arrowhead of ${line.link.id}`);
      }
    }
  }
  texts.forEach((a, i) => {
    texts.slice(i + 1).forEach((b) => {
      if (boxesOverlap(a.text.box, b.text.box)) found.push(`${a.id} touches ${b.id}`);
    });
  });
  return found;
};

/** Moves everything so the drawing starts at a small margin from 0, 0. */
const fit = (dots: DrawnDot[], links: DrawnLink[], pad = 6): Drawing => {
  const boxes: Box[] = [
    ...dots.map((each) => ({
      x: each.x - DOT_R,
      y: each.y - DOT_R,
      width: 2 * DOT_R,
      height: 2 * DOT_R,
    })),
    ...dots.map((each) => each.label.box),
    ...links.flatMap((each) => (each.amount === null ? [] : [each.amount.box])),
  ];
  const left = Math.min(...boxes.map((box) => box.x)) - pad;
  const top = Math.min(...boxes.map((box) => box.y)) - pad;
  const right = Math.max(...boxes.map((box) => box.x + box.width)) + pad;
  const bottom = Math.max(...boxes.map((box) => box.y + box.height)) + pad;
  return {
    width: Math.ceil(right - left),
    height: Math.ceil(bottom - top),
    dots: dots.map((each) => ({
      ...each,
      x: each.x - left,
      y: each.y - top,
      label: shiftText(each.label, -left, -top),
    })),
    links: links.map((each) => ({
      ...each,
      x1: each.x1 - left,
      y1: each.y1 - top,
      x2: each.x2 - left,
      y2: each.y2 - top,
      amount: each.amount === null ? null : shiftText(each.amount, -left, -top),
    })),
  };
};

/**
 * The order to set the answer's dots in a row so each link joins neighbours:
 * the shared dot of two links goes in the middle.
 */
export const rowOrder = (
  dots: readonly MapDot[],
  links: readonly MapLink[],
): MapDot[] => {
  const joins = (a: MapDot, b: MapDot) =>
    links.some(
      (link) =>
        (link.from === a.id && link.to === b.id) ||
        (link.from === b.id && link.to === a.id),
    );
  const orders = (rest: MapDot[]): MapDot[][] =>
    rest.length <= 1
      ? [rest]
      : rest.flatMap((first, index) =>
          orders([...rest.slice(0, index), ...rest.slice(index + 1)]).map((tail) => [
            first,
            ...tail,
          ]),
        );
  if (dots.length > 6) return [...dots];
  const neighbours = (order: MapDot[]) =>
    order.slice(1).filter((dot, index) => joins(order[index] as MapDot, dot)).length;
  return orders([...dots]).reduce<MapDot[]>(
    (best, order) => (neighbours(order) > neighbours(best) ? order : best),
    [...dots],
  );
};

/** The answer's drawing: its dots in a row, labels under them, amounts on the lines. */
export const answerDrawing = (
  dots: readonly MapDot[],
  links: readonly MapLink[],
): Drawing => {
  const order = rowOrder(linkedDots(dots, links), links);
  const step = order.length >= 3 ? 150 : 190;
  const at = new Map(order.map((dot, index) => [dot.id, index * step] as const));
  const labelChars = Math.floor((step - 2 * GAP) / (CHAR * LABEL_SIZE));
  const drawnDots = order.map((dot, index): DrawnDot => {
    const lines = labelLines(dot.label, labelChars);
    const width = textWidth(lines, LABEL_SIZE);
    return {
      dot,
      x: index * step,
      y: 0,
      label: textAt(lines, LABEL_SIZE, index * step - width / 2, DOT_R + GAP, "middle"),
    };
  });
  const drawnLinks = links.flatMap((link): DrawnLink[] => {
    const x1 = at.get(link.from);
    const x2 = at.get(link.to);
    if (x1 === undefined || x2 === undefined) return [];
    const words = shortAmount(link);
    const room = Math.abs(x2 - x1) - 2 * DOT_R - 2 * GAP;
    const lines =
      words === null ? null : labelLines(words, Math.floor(room / (CHAR * AMOUNT_SIZE)));
    const amount =
      lines === null
        ? null
        : textAt(
            lines,
            AMOUNT_SIZE,
            (x1 + x2) / 2 - textWidth(lines, AMOUNT_SIZE) / 2,
            -GAP - lines.length * AMOUNT_SIZE * LINE_HEIGHT,
            "middle",
          );
    const arrow = hasArrow(link);
    return [{ link, x1, y1: 0, ...endAtDot(x1, 0, x2, 0, arrow), amount, arrow }];
  });
  return fit(drawnDots, drawnLinks);
};

/** The whole view: dots on a ring, each label outside it, amounts where they fit. */
/** Distance from a point to a line segment. */
export const distanceToSegment = (
  px: number,
  py: number,
  { x1, y1, x2, y2 }: Readonly<{ x1: number; y1: number; x2: number; y2: number }>,
): number => {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(
    0,
    Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(px - (x1 + dx * t), py - (y1 + dy * t));
};

/** How much further than half its height an amount's middle may sit from its line. */
export const MAX_GAP = 6;

/** The centre of a text's box. */
export const boxCentre = (box: Box) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/**
 * Whether an amount reads as its own line's: its centre is nearer that line
 * than any other line in the drawing.
 */
export const nearestIsOwn = (
  drawing: Drawing,
  own: DrawnLink,
  text: DrawnText,
): boolean => {
  const { x, y } = boxCentre(text.box);
  const mine = distanceToSegment(x, y, own);
  // Close enough to read as the line's own: the text's middle is within
  // half its height (plus a little) of the line, whatever the line's slope.
  if (mine > text.box.height / 2 + MAX_GAP) return false;
  return drawing.links.every(
    (other) => other.link.id === own.link.id || distanceToSegment(x, y, other) > mine,
  );
};

export type RingFit = Readonly<{
  labelChars: number;
  amountChars: number;
  radiusPerDot: number;
}>;

/** Wide screens: roomy. Phones: shorter label lines and a tighter ring, so text stays legible. */
export const RING_WIDE: RingFit = { labelChars: 14, amountChars: 16, radiusPerDot: 23 };
export const RING_PHONE: RingFit = { labelChars: 9, amountChars: 10, radiusPerDot: 16 };

export const ringDrawing = (
  dots: readonly MapDot[],
  links: readonly MapLink[],
  size: RingFit = RING_WIDE,
): Drawing => {
  const shown = linkedDots(dots, links);
  const radius = Math.max(80, size.radiusPerDot * shown.length);
  const drawnDots = shown.map((dot, index): DrawnDot => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / Math.max(shown.length, 1);
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const x = radius * ux;
    const y = radius * uy;
    const lines = labelLines(dot.label, size.labelChars);
    const width = textWidth(lines, LABEL_SIZE);
    const height = lines.length * LABEL_SIZE * LINE_HEIGHT;
    // Near the top or bottom the label goes above or below its dot, clear of
    // the lines that come in from the side; elsewhere it goes beside it.
    const upright = Math.abs(uy) > 0.85;
    const label =
      !upright && ux > 0.35
        ? textAt(lines, LABEL_SIZE, x + DOT_R + GAP, y - height / 2, "start")
        : !upright && ux < -0.35
          ? textAt(lines, LABEL_SIZE, x - DOT_R - GAP - width, y - height / 2, "end")
          : uy < 0
            ? textAt(lines, LABEL_SIZE, x - width / 2, y - DOT_R - GAP - height, "middle")
            : textAt(lines, LABEL_SIZE, x - width / 2, y + DOT_R + GAP, "middle");
    return { dot, x, y, label };
  });
  const at = new Map(drawnDots.map((each) => [each.dot.id, each] as const));
  const bare = links.flatMap((link) => {
    const from = at.get(link.from);
    const to = at.get(link.to);
    return from === undefined || to === undefined
      ? []
      : [
          {
            link,
            x1: from.x,
            y1: from.y,
            ...endAtDot(from.x, from.y, to.x, to.y, hasArrow(link)),
            amount: null,
            arrow: hasArrow(link),
          },
        ];
  });
  // Each amount goes at the first spot along its line that touches nothing.
  const placed: DrawnLink[] = [];
  for (const line of bare) {
    const words = shortAmount(line.link);
    let amount: DrawnText | null = null;
    const tries =
      words === null
        ? []
        : // On the line first, at either width, then just beside it.
          [[0], [1, -1]].flatMap((sides) =>
            [size.amountChars, 8, 6].flatMap((chars) =>
              sides.flatMap((side) =>
                [0.5, 0.4, 0.6, 0.3, 0.7, 0.25, 0.75, 0.2, 0.8].map((t) => ({
                  chars,
                  t,
                  side,
                })),
              ),
            ),
          );
    const length = Math.hypot(line.x2 - line.x1, line.y2 - line.y1) || 1;
    const nx = -(line.y2 - line.y1) / length;
    const ny = (line.x2 - line.x1) / length;
    for (const { chars, t, side } of tries) {
      if (words === null || amount !== null) break;
      {
        const lines = labelLines(words, chars);
        const width = textWidth(lines, AMOUNT_SIZE);
        const height = lines.length * AMOUNT_SIZE * LINE_HEIGHT;
        // On the line, or just beside it when the line is crowded there: half
        // the text's height across, so it stays the line's own.
        const off = side * (height / 2 + 3);
        const cx = line.x1 + (line.x2 - line.x1) * t + nx * off;
        const cy = line.y1 + (line.y2 - line.y1) * t + ny * off;
        const text = textAt(
          lines,
          AMOUNT_SIZE,
          cx - width / 2,
          cy - height / 2,
          "middle",
        );
        const trial: Drawing = {
          width: 0,
          height: 0,
          dots: drawnDots,
          links: [
            ...placed,
            ...bare.filter(
              (each) =>
                !placed.some((p) => p.link.id === each.link.id) &&
                each.link.id !== line.link.id,
            ),
            { ...line, amount: text },
          ],
        };
        const dotHit = drawnDots.some((each) =>
          boxesOverlap(text.box, {
            x: each.x - DOT_R,
            y: each.y - DOT_R,
            width: 2 * DOT_R,
            height: 2 * DOT_R,
          }),
        );
        if (
          !dotHit &&
          clashes(trial).length === 0 &&
          nearestIsOwn(trial, { ...line, amount: text }, text)
        )
          amount = text;
      }
    }
    placed.push({ ...line, amount });
  }
  return fit(drawnDots, placed);
};
