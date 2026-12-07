/**
 * The pure motion behind Twin Recap's objects (#1018): the heart's beat and
 * the globe card's flight from the whole globe down the walk. Kept apart
 * from three.js so it can be tested.
 */

export type ObjectMotion =
  | Readonly<{ kind: "beat"; bpm: number }>
  | Readonly<{ kind: "lift" }>
  | Readonly<{ kind: "turn" }>;

/** Two beats per cycle, lub then dub, at `bpm`: 1 at rest, up to about 1.07. */
export const beatScale = (seconds: number, bpm: number): number => {
  const phase = ((((seconds * bpm) / 60) % 1) + 1) % 1;
  const bump = (centre: number, height: number) =>
    height * Math.exp(-(((phase - centre) / 0.045) ** 2));
  return 1 + bump(0.08, 0.07) + bump(0.28, 0.04);
};

export const easeInOut = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
};

/**
 * The flight in seconds: hold on the whole globe, dive to the walk's start,
 * walk it at street height, then rise until the whole walk is in view.
 */
export const FLIGHT = { hold: 1.2, dive: 1.6, walk: 3.6, rise: 1.4 } as const;
export const FLIGHT_SECONDS = FLIGHT.hold + FLIGHT.dive + FLIGHT.walk + FLIGHT.rise;

export type FlightPose = Readonly<{
  /** 0 on the whole globe, 1 at street scale. */
  zoom: number;
  /** How much of the trail is drawn, 0 to 1. */
  drawn: number;
  /** 0 at street height, 1 with the whole walk in view. */
  rise: number;
}>;

export const flightPose = (seconds: number): FlightPose => {
  const dive = easeInOut((seconds - FLIGHT.hold) / FLIGHT.dive);
  const walk = easeInOut((seconds - FLIGHT.hold - FLIGHT.dive) / FLIGHT.walk);
  const rise = easeInOut(
    (seconds - FLIGHT.hold - FLIGHT.dive - FLIGHT.walk) / FLIGHT.rise,
  );
  return { zoom: dive, drawn: walk, rise };
};
