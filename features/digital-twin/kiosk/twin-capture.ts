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
 * There is a twin to save once its body has loaded; the organs may follow
 * (a slow atlas never holds Save). A body that failed to load is none.
 */
export const twinDrawn = (body: "loading" | "ready" | "failed"): TwinDrawn =>
  body === "ready" ? "drawn" : body;

/** The most a capture draws at: enough for the saved poster, kept small for memory. */
const MOST_CAPTURE_RATIO = 3;

/**
 * The pixel ratio a capture draws at, so the twin reaches the saved
 * poster's box (`boxPx` tall) without being scaled up (jagged edges): at
 * least the screen's own, and the box's height over the canvas's, rounded
 * up to a quarter.
 */
export const capturePixelRatio = (
  canvasCssHeight: number,
  current: number,
  boxPx: number,
): number => {
  if (!(canvasCssHeight > 0)) return current;
  const wanted = Math.ceil((boxPx / canvasCssHeight) * 4) / 4;
  return Math.max(current, Math.min(MOST_CAPTURE_RATIO, wanted));
};

/**
 * A capture at another pixel ratio: set it, draw and read, then always put
 * the screen's ratio back and draw once more (a resize clears the canvas).
 * A draw that throws (a lost graphics context) gives null; a redraw that
 * throws is let go, so a capture never throws.
 */
export const captureAtRatio = (
  step: Readonly<{
    current: number;
    ratio: number;
    setRatio: (ratio: number) => void;
    draw: () => string | null;
    redraw: () => void;
  }>,
): string | null => {
  const changed = step.ratio !== step.current;
  try {
    if (changed) step.setRatio(step.ratio);
    return step.draw();
  } catch {
    return null;
  } finally {
    if (changed) {
      try {
        step.setRatio(step.current);
        step.redraw();
      } catch {
        // The screen draws again on its next frame.
      }
    }
  }
};
