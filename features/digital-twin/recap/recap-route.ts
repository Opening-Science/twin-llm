/**
 * The route behind "Where you moved" (#1018): a walk as lat/lon points from
 * the data, never from the globe file. Pure, so the flight's target, the flat
 * route view and the saved picture all come from the same points.
 *
 * The demo walk is made up: a loop around Vondelpark in Amsterdam, sized to
 * the demo person's latest walk, one point every few seconds. It stays on
 * land inside DEMO_ROUTE_BOX. Not a recording of anyone.
 */

/** One point of a walk: degrees, and seconds from the walk's start. */
export type RoutePoint = Readonly<{ lat: number; lon: number; at: number }>;
export type WalkRoute = readonly RoutePoint[];

const EARTH_M = 6_371_008.8;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Metres between two points along the ground (haversine). */
export const metresBetween = (a: RoutePoint, b: RoutePoint): number => {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** Metres walked from the start, at each point. */
export const runningMetres = (route: WalkRoute): readonly number[] =>
  route.reduce<number[]>(
    (sums, point, index) => [
      ...sums,
      index === 0 ? 0 : sums[index - 1]! + metresBetween(route[index - 1]!, point),
    ],
    [],
  );

export const routeMetres = (route: WalkRoute): number => runningMetres(route).at(-1) ?? 0;

/** The middle of the route's box: where the globe turns to and the pin goes. */
export const routeCentre = (route: WalkRoute): Readonly<{ lat: number; lon: number }> => {
  const lats = route.map((point) => point.lat);
  const lons = route.map((point) => point.lon);
  return {
    lat: (Math.min(...lats) + Math.max(...lats)) / 2,
    lon: (Math.min(...lons) + Math.max(...lons)) / 2,
  };
};

/** The point `metres` along the route, between its two neighbours. */
const pointAt = (
  route: WalkRoute,
  sums: readonly number[],
  metres: number,
): RoutePoint => {
  const index = Math.max(
    1,
    sums.findIndex((sum) => sum >= metres),
  );
  const a = route[index - 1]!;
  const b = route[index]!;
  const span = sums[index]! - sums[index - 1]!;
  const t = span === 0 ? 0 : (metres - sums[index - 1]!) / span;
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lon: a.lon + (b.lon - a.lon) * t,
    at: a.at + (b.at - a.at) * t,
  };
};

/** How much of each end a shared picture leaves out, as run-tracker apps do. */
export const PRIVACY_TRIM_M = 200;

/**
 * The route without its first and last `metres`, so a saved or shared
 * picture never shows where a walk starts or ends (often a front door). A
 * route too short to keep anything gives an empty route.
 */
export const trimEnds = (
  route: WalkRoute,
  metres: number = PRIVACY_TRIM_M,
): WalkRoute => {
  const sums = runningMetres(route);
  const total = sums.at(-1) ?? 0;
  if (route.length < 2 || total <= 2 * metres) return [];
  const inside = route.filter(
    (_, index) => sums[index]! > metres && sums[index]! < total - metres,
  );
  return [pointAt(route, sums, metres), ...inside, pointAt(route, sums, total - metres)];
};

/**
 * The route a saved or shared picture may draw. Only ever the trimmed one,
 * and none at all when location is kept out of shares (real-data step 5:
 * real walks start hidden until the person turns them on).
 */
export const shareRoute = (
  route: WalkRoute | null,
  locationInShares: boolean,
): WalkRoute | null => {
  if (route === null || !locationInShares) return null;
  const trimmed = trimEnds(route);
  return trimmed.length < 2 ? null : trimmed;
};

export type Fitted = Readonly<{
  points: readonly Readonly<{ x: number; y: number }>[];
  width: number;
  height: number;
}>;

/**
 * The route in local Web Mercator, scaled to fit a `width` × `height` box
 * with `pad` around it, centred and never stretched. North is up.
 */
export const fitRoute = (
  route: WalkRoute,
  width: number,
  height: number,
  pad: number,
): Fitted => {
  const projected = route.map((point) => ({
    x: rad(point.lon),
    y: -Math.log(Math.tan(Math.PI / 4 + rad(point.lat) / 2)),
  }));
  const xs = projected.map((point) => point.x);
  const ys = projected.map((point) => point.y);
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  const spanX = maxX - minX || 1e-9;
  const spanY = maxY - minY || 1e-9;
  const scale = Math.min((width - 2 * pad) / spanX, (height - 2 * pad) / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;
  return {
    width,
    height,
    points: projected.map((point) => ({
      x: offsetX + (point.x - minX) * scale,
      y: offsetY + (point.y - minY) * scale,
    })),
  };
};

/** The SVG `points` attribute for a fitted route. */
export const svgPoints = (fitted: Fitted): string =>
  fitted.points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

/** Where the made-up walk stays: Amsterdam around Vondelpark, all on land. */
export const DEMO_ROUTE_BOX = {
  south: 52.348,
  north: 52.368,
  west: 4.84,
  east: 4.897,
} as const;

const PARK = { lat: 52.358, lon: 4.8686 } as const;
const SECONDS_PER_POINT = 6;

/**
 * The made-up loop's corners, in park lengths east and north of where it
 * starts: out along the south side of a long park running south-west to
 * north-east, round its far end, and back along the north side, with a
 * few turns where streets would be.
 */
const LOOP: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.9, 0.18],
  [1.15, 0.12],
  [2.1, 0.42],
  [2.9, 0.78],
  [3.25, 1.12],
  [3.05, 1.38],
  [2.55, 1.3],
  [2.35, 1.06],
  [1.4, 0.9],
  [0.55, 0.78],
  [0.05, 0.62],
  [-0.3, 0.36],
  [0, 0],
];

type Flat = Readonly<{ east: number; north: number }>;

/** Rounds the corners a little (Chaikin), so turns read as streets, not spikes. */
const rounded = (points: readonly Flat[]): readonly Flat[] =>
  points.slice(1).flatMap((point, index) => {
    const from = points[index]!;
    const at = (t: number) => ({
      east: from.east + (point.east - from.east) * t,
      north: from.north + (point.north - from.north) * t,
    });
    return [at(0.2), at(0.8)];
  });

/** `count + 1` points evenly spaced along a closed line, the last on the first. */
const resampled = (line: readonly Flat[], count: number): readonly Flat[] => {
  const closed = [...line, line[0]!];
  const sums = closed.reduce<number[]>(
    (acc, point, index) => [
      ...acc,
      index === 0
        ? 0
        : acc[index - 1]! +
          Math.hypot(
            point.east - closed[index - 1]!.east,
            point.north - closed[index - 1]!.north,
          ),
    ],
    [],
  );
  const total = sums.at(-1)!;
  return Array.from({ length: count + 1 }, (_, index) => {
    const along = (total * index) / count;
    const next = Math.min(
      closed.length - 1,
      Math.max(
        1,
        sums.findIndex((sum) => sum >= along),
      ),
    );
    const a = closed[next - 1]!;
    const b = closed[next]!;
    const span = sums[next]! - sums[next - 1]!;
    const t = span === 0 ? 0 : (along - sums[next - 1]!) / span;
    return {
      east: a.east + (b.east - a.east) * t,
      north: a.north + (b.north - a.north) * t,
    };
  });
};

/**
 * A made-up loop around Vondelpark (see LOOP), its length exactly `km` and
 * its time `minutes`, one point every 6 seconds, centred on the park.
 * Deterministic: the same walk gives the same points.
 */
export const demoWalkRoute = (km: number, minutes: number): WalkRoute => {
  const count = Math.max(8, Math.round((minutes * 60) / SECONDS_PER_POINT));
  const corners = LOOP.map(([east, north]) => ({ east, north }));
  const shape = resampled(rounded(rounded(corners)), count);
  const unit = shape.reduce(
    (sum, point, index) =>
      index === 0
        ? 0
        : sum +
          Math.hypot(
            point.east - shape[index - 1]!.east,
            point.north - shape[index - 1]!.north,
          ),
    0,
  );
  const metres = (km * 1000) / unit;
  const easts = shape.map((point) => point.east);
  const norths = shape.map((point) => point.north);
  const middle = {
    east: (Math.min(...easts) + Math.max(...easts)) / 2,
    north: (Math.min(...norths) + Math.max(...norths)) / 2,
  };
  const perDegLat = (Math.PI * EARTH_M) / 180;
  const perDegLon = perDegLat * Math.cos(rad(PARK.lat));
  return shape.map((point, index) => ({
    lat: PARK.lat + ((point.north - middle.north) * metres) / perDegLat,
    lon: PARK.lon + ((point.east - middle.east) * metres) / perDegLon,
    at: Math.round((index * minutes * 60) / count),
  }));
};
