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

/** The globe's radius in model units, as Blender builds it. */
export const GLOBE_RADIUS = 0.5;

/**
 * A lat/lon on the globe model, in glTF axes (Y up): latitude 0, longitude
 * 0 faces +Z, the camera's side; north is +Y; east is +X. This is the
 * convention Blender's globe script lays the land with (`ll` in
 * globe_v3.py, Z up, turned to Y up on export).
 */
export const globePoint = (
  lat: number,
  lon: number,
  radius: number = GLOBE_RADIUS,
): readonly [number, number, number] => {
  const la = (lat * Math.PI) / 180;
  const lo = (lon * Math.PI) / 180;
  return [
    radius * Math.cos(la) * Math.sin(lo),
    radius * Math.sin(la),
    radius * Math.cos(la) * Math.cos(lo),
  ];
};

/** The camera's distance from the globe's centre: whole globe, then down over the walk. */
export const CAMERA_FAR = 3.1;
export const CAMERA_NEAR = 0.95;
