/**
 * Twin Recap's story player as pure steps (#1018): where a tap, a swipe or a
 * key takes the story. The component only feeds gestures in.
 */

export const CARD_MS = 7000;
/** A press held this long pauses instead of turning the card. */
export const HOLD_MS = 220;
/** A drag this far down closes the story; this far sideways turns a card. */
export const CLOSE_DRAG = 90;
export const TURN_DRAG = 60;

export type Gesture = "next" | "back" | "close" | "none";

/** A finished press on the stage, from where it started to where it ended. */
export const gestureOf = (
  press: Readonly<{ dx: number; dy: number; held: boolean; x: number; width: number }>,
): Gesture => {
  if (press.held) return "none";
  if (press.dy > CLOSE_DRAG && press.dy > Math.abs(press.dx)) return "close";
  if (Math.abs(press.dx) > TURN_DRAG) return press.dx < 0 ? "next" : "back";
  if (Math.abs(press.dx) > 12 || Math.abs(press.dy) > 12) return "none";
  return press.x < press.width / 3 ? "back" : "next";
};

export const keyGesture = (key: string): Gesture | "pause" =>
  key === "ArrowRight"
    ? "next"
    : key === "ArrowLeft"
      ? "back"
      : key === "Escape"
        ? "close"
        : key === " "
          ? "pause"
          : "none";

/** The card a gesture leads to; next past the last card stays on it. */
export const step = (index: number, count: number, gesture: Gesture): number =>
  gesture === "next"
    ? Math.min(index + 1, count - 1)
    : gesture === "back"
      ? Math.max(index - 1, 0)
      : index;
