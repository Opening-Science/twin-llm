/**
 * Twin Recap's card timer as pure steps (#1018): time on a card runs only
 * while the story plays, survives a pause, and starts again from zero only
 * when the card changes. The globe card moves on when its flight lands, a
 * breath later, with its usual length only as a cap.
 */

export type CardClock = Readonly<{ index: number; elapsed: number }>;

/** A breath on the landed globe before the story moves on. */
export const AFTER_FLIGHT_MS = 1500;

/** Time on the open card, advanced by `dt` milliseconds when the story plays. */
export const advance = (
  clock: CardClock,
  index: number,
  dt: number,
  speed: number,
  running: boolean,
): CardClock => {
  if (clock.index !== index) return { index, elapsed: 0 };
  return running ? { index, elapsed: clock.elapsed + dt * speed } : clock;
};

/** How long the open card stays: its own length, or until a breath after the flight lands. */
export const cardLength = (length: number, landedAt: number | null): number =>
  landedAt === null ? length : Math.min(length, landedAt + AFTER_FLIGHT_MS);

/**
 * The globe card's length: a breath after the flight lands, its cap only as
 * a cap; when the globe cannot fly (no GLB on this machine, WebGL failed),
 * just a words card's length, so the still never stalls the story.
 */
export const flightCardLength = (
  cap: number,
  wordsLength: number,
  landedAt: number | null,
  stillOnly: boolean,
): number => (stillOnly ? wordsLength : cardLength(cap, landedAt));

export const progressOf = (clock: CardClock, length: number): number =>
  length <= 0 ? 1 : Math.min(1, clock.elapsed / length);

export const isDue = (clock: CardClock, length: number): boolean =>
  clock.elapsed >= length;

/**
 * The longest a card waits for its 3D twin before its timer runs anyway. On
 * a cold load the organ atlas can take longer than the card itself, and the
 * story moved on while only "Loading reference atlas…" had shown.
 */
export const TWIN_WAIT_MS = 12_000;

/** What the card's 3D view says about itself, as the Your Day viewer reports it. */
export type TwinState = "loading" | "ready" | "unavailable";

/**
 * The Your Day viewer's report as Recap reads it: an atlas that failed to
 * load (#1093) holds nothing, like one that cannot load.
 */
export const twinStateOf = (availability: TwinState | "failed"): TwinState =>
  availability === "failed" ? "unavailable" : availability;

/** The cards whose timer waits for their 3D view: the heart card's beating organs. */
export const waitsForTwin = (kind: string): boolean => kind === "heart";

/**
 * Whether the open card's timer is held for its twin: only while a card that
 * waits is still loading it, and not past `TWIN_WAIT_MS`. A view that cannot
 * load (no WebGL, an error) holds nothing.
 */
export const heldForTwin = (kind: string, twin: TwinState, waitedOut: boolean): boolean =>
  waitsForTwin(kind) && twin === "loading" && !waitedOut;
