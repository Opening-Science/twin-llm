/**
 * Twin Recap's story player as pure steps (#1018): where a tap, a swipe or a
 * key takes the story. The component only feeds gestures in.
 */

import { type CardTiming } from "./recap-model";

/**
 * How long each card stays (spec §3): 6 s for words, 9 s for a chart, the
 * globe's flight and a breath after it; the guess waits for its answer and
 * then holds 4 s on the reveal.
 */
export const CARD_MS: Readonly<Record<CardTiming, number>> = {
  text: 6000,
  chart: 9000,
  // A cap only: the globe card moves on a breath after its flight lands.
  flight: 14000,
  guess: 4000,
  // The Walking and running card: the demo body walks, then runs (PACE_CLIP_MS each).
  motion: 12000,
};

/** Playback speeds, in the order the speed button steps through them. */
export const SPEEDS = [1, 1.5, 0.75] as const;
export type Speed = (typeof SPEEDS)[number];
export const nextSpeed = (speed: Speed): Speed =>
  SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;

/** Hide numbers (spec §8): every digit becomes a dot, so the shape stays and the values go. */
export const maskNumbers = (text: string): string => text.replace(/\d/g, "•");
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
