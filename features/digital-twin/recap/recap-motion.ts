/**
 * The pure motion behind Twin Recap's globe card (#1018): the globe turns
 * to where the walk was, then the camera dives down to it. Kept apart from
 * three.js so it can be tested.
 */

export const easeInOut = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
};

/**
 * The flight in seconds: hold on the whole globe, turn until the walk faces
 * us, dive down to it, then settle on the pin before the route view.
 */
export const FLIGHT = { hold: 0.8, turn: 1.8, dive: 2.2, settle: 0.6 } as const;
export const FLIGHT_SECONDS = FLIGHT.hold + FLIGHT.turn + FLIGHT.dive + FLIGHT.settle;

export type FlightPose = Readonly<{
  /** 0 facing the start, 1 with the walk's centre facing the camera. */
  turn: number;
  /** 0 on the whole globe, 1 down over the walk. */
  zoom: number;
}>;

export const flightPose = (seconds: number): FlightPose => ({
  turn: easeInOut((seconds - FLIGHT.hold) / FLIGHT.turn),
  zoom: easeInOut((seconds - FLIGHT.hold - FLIGHT.turn) / FLIGHT.dive),
});

/** The globe's radii in model units (globe_v3.json): the sea, and the top of the land. */
export const GLOBE_RADIUS = 0.5;
export const LAND_RADIUS = 0.505;

/**
 * A lat/lon on the globe model, as globe_v3.json defines it: glTF axes, Y
 * up and north; latitude 0, longitude 0 on +X; 90° east on -Z.
 */
export const globePoint = (
  lat: number,
  lon: number,
  radius: number = GLOBE_RADIUS,
): readonly [number, number, number] => {
  const la = (lat * Math.PI) / 180;
  const lo = (lon * Math.PI) / 180;
  return [
    radius * Math.cos(la) * Math.cos(lo),
    radius * Math.sin(la),
    -radius * Math.cos(la) * Math.sin(lo),
  ];
};

/** The camera's distance from the globe's centre: whole globe, then down over the walk. */
export const CAMERA_FAR = 3.1;
export const CAMERA_NEAR = 0.74;

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;

/**
 * The words of a big line part way through a count-up: every number in
 * `text` at `t` (0 to 1, eased) of its value, written with the same
 * decimals and thousands commas, the words around it untouched. So
 * "7 hr 25 min" counts both its numbers up together and ends as written.
 */
export const countedText = (text: string, t: number): string => {
  const eased = 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
  if (eased >= 1) return text;
  return text.replace(NUMBER, (written) => {
    const decimals = written.split(".")[1]?.length ?? 0;
    const value = Number(written.replaceAll(",", "")) * eased;
    const fixed = value.toFixed(decimals);
    if (!written.includes(",")) return fixed;
    const [whole, part] = fixed.split(".");
    const grouped = (whole ?? "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return part === undefined ? grouped : `${grouped}.${part}`;
  });
};

export type LatLon = Readonly<{ lat: number; lon: number }>;

/** How far the pin may move to sit wholly on land, in degrees, and the rings it tries. */
export const PIN_SEARCH = { rings: [0.3, 0.6, 0.9, 1.2, 1.5], directions: 16 } as const;

/**
 * Where to try the globe's pin, nearest first: the walk's own centre, then
 * rings around it. The globe's coast is coarse (Natural Earth 110m, out by
 * 10 to 50 km), so a walk near the sea can put the pin over water; the
 * pin marks the region, not the street, and moves to the first spot that
 * is land all round.
 */
export const pinCandidates = (centre: LatLon): readonly LatLon[] => [
  centre,
  ...PIN_SEARCH.rings.flatMap((ring) =>
    Array.from({ length: PIN_SEARCH.directions }, (_, index) => {
      const angle = (2 * Math.PI * index) / PIN_SEARCH.directions;
      return {
        lat: centre.lat + ring * Math.sin(angle),
        lon:
          centre.lon + (ring * Math.cos(angle)) / Math.cos((centre.lat * Math.PI) / 180),
      };
    }),
  ),
];

/** The points round a pin's disc of `radius` degrees, to check it is land all round. */
export const discAround = (spot: LatLon, radius: number): readonly LatLon[] => [
  spot,
  ...Array.from({ length: 8 }, (_, index) => {
    const angle = (2 * Math.PI * index) / 8;
    return {
      lat: spot.lat + radius * Math.sin(angle),
      lon: spot.lon + (radius * Math.cos(angle)) / Math.cos((spot.lat * Math.PI) / 180),
    };
  }),
];

/** The first candidate whose disc is all land, or the walk's own centre when none is. */
export const pinSpot = (
  centre: LatLon,
  radius: number,
  isLand: (point: LatLon) => boolean,
): LatLon =>
  pinCandidates(centre).find((spot) => discAround(spot, radius).every(isLand)) ?? centre;
