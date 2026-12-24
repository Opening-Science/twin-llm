import { Matrix4, Quaternion, Vector3 } from "three";

/**
 * Taking the twin apart on one slider (#935): the whole body, then its four
 * layers side by side (body surface, bones, organs, vessels), then every piece
 * lying flat in a grid, largest first. Dragging back rebuilds the body
 * exactly: at 0 every piece is at its home, with no turn and no scale.
 *
 * Pure numbers, in the atlas frame (metres, +Y up, +Z forward, +X the body's
 * left). The view reads a piece's place, turn, scale and dimming at slider
 * value t from here, so the motion is tested without a renderer.
 */

export const TAKE_APART_LAYERS = ["body", "bones", "organs", "vessels"] as const;
export type TakeApartLayer = (typeof TAKE_APART_LAYERS)[number];

/** The three named stops of the slider. */
export const STOPS = { body: 0, layers: 0.5, pieces: 1 } as const;
export type StopName = keyof typeof STOPS;

/** The layers stand still around their stop, so the label sits where the view is. */
export const LAYERS_HOLD: readonly [number, number] = [0.42, 0.58];

/** Space between two layer figures, and between pieces in the grid (m). */
export const LAYER_GAP_M = 0.12;
export const GRID_GAP_M = 0.035;
/** In the grid a piece shorter than this is shown at this length, and says so. */
export const MIN_SHOWN_M = 0.04;
/** The vessel tree is shown at this scale in the grid, so bones and organs get room. */
export const VESSELS_SHOWN = 0.5;

/** In the second half each layer leaves in turn: [start, end] of the half. */
export const LAYER_WINDOWS: Readonly<Record<TakeApartLayer, readonly [number, number]>> =
  {
    body: [0, 0.12],
    bones: [0.06, 0.52],
    organs: [0.5, 0.78],
    vessels: [0.76, 1],
  };
/** Layers still waiting step back this far and dim by this share while another settles. */
export const WAIT_BACK_M = 0.45;
export const WAIT_DIM = 0.85;
/** The vessel tree, as wide as the body, fades almost away while it waits, so it never crosses the rows of bones. */
export const VESSELS_WAIT_DIM = 0.97;

export type Box = Readonly<{ min: Vector3; max: Vector3 }>;

/** Where each layer figure stands: its shift sideways, so their outlines have even gaps. */
export const layerShifts = (
  outlines: Readonly<Record<TakeApartLayer, Box>>,
  gap = LAYER_GAP_M,
): Readonly<{ shift: Readonly<Record<TakeApartLayer, number>>; width: number }> => {
  const widths = TAKE_APART_LAYERS.map((l) => outlines[l].max.x - outlines[l].min.x);
  const width = widths.reduce((a, w) => a + w, 0) + gap * (TAKE_APART_LAYERS.length - 1);
  let edge = -width / 2;
  const shift = {} as Record<TakeApartLayer, number>;
  TAKE_APART_LAYERS.forEach((l, i) => {
    shift[l] = edge - outlines[l].min.x;
    edge += widths[i]! + gap;
  });
  return { shift, width };
};

/**
 * A piece's own axes, longest first, as the turn that lays it flat facing the
 * viewer (longest across, next up). Signs follow the skew along each axis, so
 * alike pieces (left and right ribs) lie alike. `positions` are centred on
 * the piece.
 */
export const flatLay = (
  positions: ArrayLike<number>,
): Readonly<{ turn: Quaternion; width: number; height: number }> => {
  const n = positions.length / 3;
  const A = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < n; i++)
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++)
        A[r]![c]! += (positions[i * 3 + r]! * positions[i * 3 + c]!) / n;
  const V = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  // Jacobi sweeps: a 3 by 3 symmetric matrix settles in a few.
  for (let sweep = 0; sweep < 25; sweep++)
    for (const [P, Q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as const) {
      if (Math.abs(A[P]![Q]!) < 1e-14) continue;
      const th = 0.5 * Math.atan2(2 * A[P]![Q]!, A[Q]![Q]! - A[P]![P]!);
      const cs = Math.cos(th);
      const sn = Math.sin(th);
      for (let k = 0; k < 3; k++) {
        const x = A[k]![P]!,
          y = A[k]![Q]!;
        A[k]![P] = cs * x - sn * y;
        A[k]![Q] = sn * x + cs * y;
      }
      for (let k = 0; k < 3; k++) {
        const x = A[P]![k]!,
          y = A[Q]![k]!;
        A[P]![k] = cs * x - sn * y;
        A[Q]![k] = sn * x + cs * y;
      }
      for (let k = 0; k < 3; k++) {
        const x = V[k]![P]!,
          y = V[k]![Q]!;
        V[k]![P] = cs * x - sn * y;
        V[k]![Q] = sn * x + cs * y;
      }
    }
  const spans = [0, 1, 2].map((c) => {
    const axis = new Vector3(V[0]![c]!, V[1]![c]!, V[2]![c]!);
    let lo = Infinity,
      hi = -Infinity,
      skew = 0;
    for (let i = 0; i < n; i++) {
      const d =
        positions[i * 3]! * axis.x +
        positions[i * 3 + 1]! * axis.y +
        positions[i * 3 + 2]! * axis.z;
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
      skew += d * d * d;
    }
    return { axis, length: hi - lo, skew };
  });
  spans.sort((a, b) => b.length - a.length);
  for (const span of spans.slice(0, 2)) if (span.skew < 0) span.axis.negate();
  const third = spans[0]!.axis.clone().cross(spans[1]!.axis);
  const basis = new Matrix4().makeBasis(spans[0]!.axis, spans[1]!.axis, third);
  return {
    turn: new Quaternion().setFromRotationMatrix(basis.transpose()),
    width: spans[0]!.length,
    height: spans[1]!.length,
  };
};

export type GridItem = Readonly<{
  layer: TakeApartLayer;
  /** Laid-flat width and height at true size (m). */
  width: number;
  height: number;
  /** Larger first within a section. */
  size: number;
}>;

export type GridPlace = Readonly<{ x: number; y: number; shown: number }>;

/** Sections, top to bottom: the vessel tree, then bones, then organs. */
const SECTION: Readonly<Record<TakeApartLayer, number>> = {
  vessels: 0,
  bones: 1,
  organs: 2,
  body: 3,
};

/** How much a piece is shown at in the grid: small pieces enlarged, the vessel tree halved. */
export const shownScale = (item: GridItem): number =>
  item.layer === "vessels"
    ? VESSELS_SHOWN
    : Math.max(1, MIN_SHOWN_M / Math.max(item.width, 1e-6));

const pack = (
  items: readonly GridItem[],
  order: readonly number[],
  width: number,
  gap: number,
) => {
  const places: { x: number; y: number; w: number; h: number; row: number }[] = new Array(
    items.length,
  );
  let x = 0,
    y = 0,
    rowH = 0,
    row = 0,
    section = -1;
  const rowWidths: number[] = [];
  for (const i of order) {
    const item = items[i]!;
    const s = shownScale(item);
    const w = item.width * s,
      h = item.height * s;
    const next = SECTION[item.layer];
    const newSection = section !== -1 && next !== section;
    if ((x + w > width || newSection) && x > 0) {
      rowWidths[row] = x - gap;
      y -= rowH + gap * (newSection ? 3 : 1);
      x = 0;
      rowH = 0;
      row++;
    }
    section = next;
    places[i] = { x, y, w, h, row };
    x += w + gap;
    rowH = Math.max(rowH, h);
  }
  rowWidths[row] = x - gap;
  return { places, rowWidths, height: -(y - rowH) };
};

/**
 * Every piece's place in the grid, rows centred, top at y = 0, going down.
 * The grid's width is chosen so its shape matches the window (`aspect`, width
 * over height): no row runs off either side, whatever the window.
 */
export const gridPlaces = (
  items: readonly GridItem[],
  aspect: number,
  gap = GRID_GAP_M,
): Readonly<{ places: readonly GridPlace[]; width: number; height: number }> => {
  const order = items
    .map((_, i) => i)
    .sort(
      (a, b) =>
        SECTION[items[a]!.layer] - SECTION[items[b]!.layer] ||
        items[b]!.size - items[a]!.size,
    );
  const widest = Math.max(...items.map((it) => it.width * shownScale(it)));
  // Wider grids are shorter: find the narrowest width whose shape is no taller than the window's.
  let lo = widest,
    hi = Math.max(
      widest * 2,
      items.reduce((a, it) => a + it.width * shownScale(it) + gap, 0),
    );
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    const { height } = pack(items, order, mid, gap);
    if (mid / height >= aspect) hi = mid;
    else lo = mid;
  }
  const { places, rowWidths, height } = pack(items, order, hi, gap);
  const width = Math.max(...rowWidths);
  return {
    places: places.map((p, i) => ({
      x: -rowWidths[p.row]! / 2 + p.x + p.w / 2,
      y: p.y - p.h / 2,
      shown: shownScale(items[i]!),
    })),
    width,
    height,
  };
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

/** Which half of the slider t is in, and how far through it; the hold counts as the layers. */
export const phase = (t: number): Readonly<{ half: 0 | 1; u: number }> => {
  const [a, b] = LAYERS_HOLD;
  if (t <= a) return { half: 0, u: clamp01(t / a) };
  if (t < b) return { half: 0, u: 1 };
  return { half: 1, u: clamp01((t - b) / (1 - b)) };
};

/** With reduced motion, the slider moves between its three stops only. */
export const nearestStop = (t: number): StopName =>
  t < (STOPS.body + LAYERS_HOLD[0]) / 2
    ? "body"
    : t < (LAYERS_HOLD[1] + STOPS.pieces) / 2
      ? "layers"
      : "pieces";

export type PieceMotion = Readonly<{
  layer: TakeApartLayer;
  home: Vector3;
  /** Its home moved to its layer figure. */
  layered: Vector3;
  grid: Vector3;
  flat: Quaternion;
  shown: number;
  /** 0 for the first piece of its layer to leave, up to 1 for the last (grid order). */
  order: number;
}>;

export type PiecePose = Readonly<{
  position: Vector3;
  turn: Quaternion;
  scale: number;
  dim: number;
}>;

/** The vectors a pose is written into, reused frame to frame. */
export type PoseTarget = Readonly<{ position: Vector3; turn: Quaternion }>;

/** How far a waiting layer has stepped back and dimmed (0 to 1) at u of the second half. */
export const waiting = (layer: TakeApartLayer, u: number): number => {
  if (layer === "body" || layer === "bones") return 0;
  const start = LAYER_WINDOWS[layer][0];
  return smooth(u / 0.08) * (1 - smooth((u - (start - 0.06)) / 0.06));
};

const IDENTITY = new Quaternion();

/**
 * A piece at slider value t. First half: each layer moves as one whole figure.
 * Second half: layer by layer, its pieces leave in grid order (rows fill top
 * to bottom), arc towards the viewer, turn flat and settle.
 */
export const poseAt = (piece: PieceMotion, t: number, into: PoseTarget): PiecePose => {
  const { position, turn } = into;
  const { half, u } = phase(t);
  if (half === 0) {
    position.lerpVectors(piece.home, piece.layered, smooth(u));
    turn.copy(IDENTITY);
    return { position, turn, scale: 1, dim: 0 };
  }
  const [s, e] = LAYER_WINDOWS[piece.layer];
  const v = clamp01((u - s) / (e - s));
  const k = smooth((v - piece.order * 0.6) / 0.4);
  const wait = waiting(piece.layer, u);
  position.lerpVectors(piece.layered, piece.grid, k);
  position.setZ(position.z + Math.sin(Math.PI * k) * 0.3 - wait * WAIT_BACK_M);
  turn.slerpQuaternions(IDENTITY, piece.flat, k);
  const waitDim = piece.layer === "vessels" ? VESSELS_WAIT_DIM : WAIT_DIM;
  return { position, turn, scale: 1 + (piece.shown - 1) * k, dim: wait * waitDim };
};

/** The body surface's opacity: faint inside the whole body, solid alone, first to fade in the second half. */
export const surfaceOpacity = (t: number, inside = 0.12): number => {
  const { half, u } = phase(t);
  if (half === 0) return inside + (1 - inside) * smooth((u - 0.3) / 0.7);
  const [s, e] = LAYER_WINDOWS.body;
  return 1 - smooth((u - s) / (e - s));
};
