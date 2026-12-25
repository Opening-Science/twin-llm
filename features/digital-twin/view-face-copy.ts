import { type MotionClip } from "./motion/gait";
import { MOTION_LABEL } from "./motion/motion-copy";

/** View, the panel's second face (redesign step 2, PR 1): its fixed words. */
export const VIEW_BUTTON = "View";
export const VIEW_BACK = "Back to the panel";
export const VIEW_CLOSE = "Close View";
export const VIEW_TITLE = "View";
export const VIEW_ZOOM = "Zoom";
export const VIEW_TURN = "Turn by itself";
export const VIEW_RESET = "Back to the start";
export const VIEW_LANDMARKS = "Landmarks";
export const VIEW_LIVE = "Live";
export const VIEW_MOVEMENT = "Movement";
export const VIEW_ANATOMY = "Anatomy";
export const VIEW_ESCAPE_KEY = "Esc";
export const VIEW_RESET_KEY = "R";

/** The Live row's state, on its right. */
export const liveState = (mode: "hr" | "glucose" | null): string =>
  mode === "hr" ? "Heartbeat on" : mode === "glucose" ? "Glucose on" : "Heartbeat off";

/** The Movement row's state, on its right: the clip playing, or Still. */
export const movementState = (clip: MotionClip | null): string =>
  clip === null ? "Still" : MOTION_LABEL[clip];

/** The fold that holds a chat card's source credits and licences. */
export const SOURCE_FOLD = "Source";
