import { type Camera, type Vector3 } from "three";

/**
 * One front-facing frame of the twin (#1018), as a pure step around a
 * render: turn the camera about its up axis by `turn` around `target`,
 * render and read, then put the camera back exactly as it was, whatever
 * the render did. Kept apart from the Canvas so it can be tested.
 */
export const captureTurned = (
  camera: Camera,
  target: Vector3,
  turn: number,
  renderAndRead: () => string | null,
): string | null => {
  const position = camera.position.clone();
  const quaternion = camera.quaternion.clone();
  const offset = position.clone().sub(target).applyAxisAngle(camera.up, turn);
  camera.position.copy(target).add(offset);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  try {
    return renderAndRead();
  } catch {
    return null;
  } finally {
    camera.position.copy(position);
    camera.quaternion.copy(quaternion);
    camera.updateMatrixWorld();
  }
};

/** Where the twin a capture would show stands: not drawn yet, drawn, or failed. */
export type TwinDrawn = "loading" | "drawn" | "failed";

/**
 * The body loaded and, when it sweeps to the organs (the demo body), the
 * organs too, or their load given up: only then is there a twin to save.
 */
export const twinDrawn = (
  state: Readonly<{
    body: "loading" | "ready" | "failed";
    anatomy: "idle" | "loading" | "ready" | "error";
    sweeps: boolean;
  }>,
): TwinDrawn => {
  if (state.body === "failed") return "failed";
  if (state.body === "loading") return "loading";
  if (!state.sweeps) return "drawn";
  return state.anatomy === "ready" || state.anatomy === "error" ? "drawn" : "loading";
};

/** The saved card's twin box is this many pixels tall (recap-save TWIN_BOX). */
const SAVED_TWIN_PX = 700;
/** The most a capture draws at: enough for the box, kept small for memory. */
const MOST_CAPTURE_RATIO = 3;

/**
 * The pixel ratio a capture draws at, so the twin reaches the saved card's
 * box without being scaled up (jagged edges): at least the screen's own, and
 * at least the box's height over the canvas's, with a little to spare.
 */
export const capturePixelRatio = (canvasCssHeight: number, current: number): number => {
  if (!(canvasCssHeight > 0)) return current;
  const wanted = Math.ceil(((SAVED_TWIN_PX * 1.25) / canvasCssHeight) * 4) / 4;
  return Math.max(current, Math.min(MOST_CAPTURE_RATIO, wanted));
};
