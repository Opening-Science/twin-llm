/**
 * Taking the twin apart (#935). The rule and its tests come from the
 * skeleton-layer branch (#567), where they spread the CT bones; the two levels
 * below (by system, then by organ inside one system) are new.
 *
 * Explode view: every structure moves outward from the body's centre along its
 * own direction, so neighbouring bones come apart without changing shape.
 *
 * - centre: the middle of the structures' extent (of their centres, per axis),
 *   so a heavy pelvis does not pull it down to the lumbar spine.
 * - direction: from that centre to the structure's centre, unit length. A
 *   structure within 1 cm of it takes the mean of the others' directions
 *   instead; when that mean is shorter than 0.1 (left and right cancel), it
 *   moves forward (+Z).
 * - distance: 0.8 of its distance from the centre, plus 2 cm. Moving in
 *   proportion keeps the order: neighbouring vertebrae, which point almost the
 *   same way, still come apart, and left and right move alike.
 *
 * open-anatomy's draft explode contract moves every structure by its bounding
 * radius plus 2 cm instead; on the Stage 1 trunk that moved T1 to T11 up by
 * one and the same 7 cm, so they never separated. A file that carries its own
 * `extras.explode` still wins. At slider value t the offset is
 * t × distance × direction. Pure numbers only, in the file's own frame
 * (metres, +Y up, +Z forward, +X the body's left).
 */
export type Vec3 = readonly [number, number, number];

export type ExplodeVector = Readonly<{ direction: Vec3; distance: number }>;

export type ExplodeInput = Readonly<{
  centre: Vec3;
  /** What the file says, when it says it; it wins over the rule. */
  given: ExplodeVector | null;
}>;

/** A centre this close to the body centre has no direction of its own. */
export const AT_CENTRE_M = 0.01;
/** A mean direction shorter than this has cancelled out. */
export const MIN_MEAN_LENGTH = 0.1;
/** How far a structure moves at t = 1, as a share of its distance from the centre. */
export const SPREAD = 0.8;
/** Added to every distance, so structures at the centre clear each other too. */
export const CLEARANCE_M = 0.02;
export const FORWARD: Vec3 = [0, 0, 1];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const length = (v: Vec3): number => Math.hypot(v[0], v[1], v[2]);
const scale = (v: Vec3, s: number): Vec3 => [v[0] * s, v[1] * s, v[2] * s];

/** The middle of the centres' extent on each axis. */
export const bodyCentre = (parts: readonly ExplodeInput[]): Vec3 => {
  if (parts.length === 0) return [0, 0, 0];
  const axis = (i: 0 | 1 | 2): number => {
    const values = parts.map((part) => part.centre[i]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  return [axis(0), axis(1), axis(2)];
};

/** One vector per input, in the same order. */
export const explodeVectors = (
  parts: readonly ExplodeInput[],
): readonly ExplodeVector[] => {
  const centre = bodyCentre(parts);
  const away = parts.map((part) => sub(part.centre, centre));
  const own = away.map((v): Vec3 | null => {
    const len = length(v);
    return len < AT_CENTRE_M ? null : scale(v, 1 / len);
  });
  const known = own.filter((dir): dir is Vec3 => dir !== null);
  const sum = known.reduce<Vec3>(
    (acc, dir) => [acc[0] + dir[0], acc[1] + dir[1], acc[2] + dir[2]],
    [0, 0, 0],
  );
  const mean = known.length > 0 ? scale(sum, 1 / known.length) : ([0, 0, 0] as Vec3);
  const meanLength = length(mean);
  const fallback = meanLength < MIN_MEAN_LENGTH ? FORWARD : scale(mean, 1 / meanLength);
  return parts.map(
    (part, index): ExplodeVector =>
      part.given ?? {
        direction: own[index] ?? fallback,
        distance: SPREAD * length(away[index]!) + CLEARANCE_M,
      },
  );
};

/** The offset at slider value t, clamped to 0..1. */
export const explodeOffset = (vector: ExplodeVector, t: number): Vec3 => {
  const amount = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  return scale(vector.direction, amount * vector.distance);
};

const isVec3 = (value: unknown): value is Vec3 =>
  Array.isArray(value) &&
  value.length === 3 &&
  value.every((n) => typeof n === "number" && Number.isFinite(n));

/** `extras.explode` from a file, or null when it is missing or malformed. */
export const parseExplode = (value: unknown): ExplodeVector | null => {
  if (!value || typeof value !== "object") return null;
  const { direction, distance } = value as { direction?: unknown; distance?: unknown };
  if (!isVec3(direction) || typeof distance !== "number" || !(distance >= 0)) return null;
  const len = length(direction);
  if (len < 1e-6 || !Number.isFinite(distance)) return null;
  return { direction: scale(direction, 1 / len), distance };
};

/** One organ for the lane layout: its key, middle and size (box extents, m), in the front view. */
export type LanePart = Readonly<{ key: string; centre: Vec3; size: Vec3 }>;

/** The body's box (m): its arms set the side lanes, its head the row above. */
export type LaneBody = Readonly<{ min: Vec3; max: Vec3 }>;

/**
 * Where each organ goes when the twin is taken apart (#935), by its key: in
 * a row above the head, or in a column beside the body, on the organ's own
 * side (the body's right is −x, so the viewer's left). Each list runs left to
 * right (the row) or top to bottom (a column), so every atlas puts an organ
 * in the same place. Paired organs move as one, side by side.
 */
export const LANE_ORDER = {
  above: ["ribs", "lung", "mouth", "brain"],
  bodyRight: ["vertebrae", "mammarygland", "liver", "kidney", "uterus"],
  bodyLeft: [
    "heart",
    "thymus",
    "spleen",
    "pancreas",
    "smallintestine",
    "largeintestine",
    "urinarybladder",
    "pelvis",
  ],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export type LaneName = keyof typeof LANE_ORDER;

/** Spacing of the lanes (m). */
export const LANES = {
  /** Between the body and a lane, and between neighbours in the row. */
  gap: 0.05,
  /** Between neighbours in a column: spread over the body's height, within these. */
  minGap: 0.02,
  maxGap: 0.1,
  /** Every organ also comes this far forward, in front of what stays behind. */
  forward: 0.08,
} as const;

const LANE_OF = new Map<string, readonly [LaneName, number]>(
  (Object.keys(LANE_ORDER) as LaneName[]).flatMap((lane) =>
    LANE_ORDER[lane].map((key, index) => [key, [lane, index] as const] as const),
  ),
);

/**
 * Taking the twin apart (#935): every organ moves to its own slot (`LANE_ORDER`)
 * in a column beside the body or the row above the head, so nothing sits over
 * the body or over another organ, and each atlas lays out the same. An organ
 * the table does not name joins the column on its own side, after the named
 * ones, higher organs first. A column is spread over the body's height,
 * centred on its middle; the row sits just above the head, centred on the
 * body. Moving each body system as a block barely moved HRA's organs, which
 * all sit in the trunk, and an angle round a ring put organs over the legs.
 *
 * Returns each organ's move, as a direction and a distance, in the same order.
 */
export const laneVectors = (
  parts: readonly LanePart[],
  body: LaneBody,
): readonly ExplodeVector[] => {
  const midX = (body.min[0] + body.max[0]) / 2;
  const midY = (body.min[1] + body.max[1]) / 2;
  const height = body.max[1] - body.min[1];
  const lanes: Record<LaneName, { index: number; rank: number }[]> = {
    above: [],
    bodyRight: [],
    bodyLeft: [],
  };
  parts.forEach((part, index) => {
    const slot = LANE_OF.get(part.key);
    if (slot) lanes[slot[0]].push({ index, rank: slot[1] });
    else
      lanes[part.centre[0] < midX ? "bodyRight" : "bodyLeft"].push({
        index,
        rank: 1000 - part.centre[1],
      });
  });
  const targets: Vec3[] = new Array(parts.length);
  const place = (index: number, x: number, y: number) => {
    targets[index] = [x, y, parts[index]!.centre[2] + LANES.forward];
  };
  for (const lane of Object.values(lanes)) lane.sort((a, b) => a.rank - b.rank);

  // The row above the head, left to right, bottoms level.
  const row = lanes.above;
  const rowWidth =
    row.reduce((sum, { index }) => sum + parts[index]!.size[0], 0) +
    LANES.gap * Math.max(0, row.length - 1);
  let x = midX - rowWidth / 2;
  for (const { index } of row) {
    const [w, h] = parts[index]!.size;
    place(index, x + w / 2, body.max[1] + LANES.gap + h / 2);
    x += w + LANES.gap;
  }

  // A column beside the body, top to bottom, centred on the body's middle.
  const column = (lane: readonly { index: number }[], side: -1 | 1) => {
    if (lane.length === 0) return;
    const width = Math.max(...lane.map(({ index }) => parts[index]!.size[0]));
    const cx =
      side < 0
        ? body.min[0] - LANES.gap - width / 2
        : body.max[0] + LANES.gap + width / 2;
    const heights = lane.reduce((sum, { index }) => sum + parts[index]!.size[1], 0);
    const gap =
      lane.length > 1
        ? Math.min(
            LANES.maxGap,
            Math.max(LANES.minGap, (height - heights) / (lane.length - 1)),
          )
        : 0;
    let y = Math.min(body.max[1], midY + (heights + gap * (lane.length - 1)) / 2);
    for (const { index } of lane) {
      const h = parts[index]!.size[1];
      place(index, cx, y - h / 2);
      y -= h + gap;
    }
  };
  column(lanes.bodyRight, -1);
  column(lanes.bodyLeft, 1);

  return parts.map((part, index) => {
    const move = sub(targets[index]!, part.centre);
    const distance = length(move);
    return distance < 1e-9
      ? { direction: FORWARD, distance: 0 }
      : { direction: scale(move, 1 / distance), distance };
  });
};
