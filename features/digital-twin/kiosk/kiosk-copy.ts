import type { SpeechLanguage } from "@/infrastructure/speech/contract";
import { ATLASES, type AtlasId } from "@/packages/anatomy/manifest";

import { kioskFullBodyVessels } from "./kiosk-atlas";
import { type KioskHint } from "./kiosk-hint";
import { type DemoBake } from "./twin-shown";

/**
 * Words on the kiosk. The kiosk stands in a public room in front of people
 * who never signed in, so it shows a synthetic body only and says so.
 */

export const KIOSK_TITLE = "TwinLLM";

/** Under the title, always shown: whose body this is. */
export const KIOSK_SUBTITLE = "A digital twin of a synthetic person";

/** The line under the twin, always on screen. */
export const KIOSK_FOOTER =
  "Research software of the Open Science Foundation. The body is synthetic: not a scan of anyone, and not advice.";

/** The 3D view's accessible name. */
export const KIOSK_VIEW_LABEL = "Synthetic body, turning slowly";

/** Without WebGL there is no twin to show. */
export const KIOSK_NEEDS_WEBGL = "This screen needs WebGL to show the twin.";

/** The body file did not load. */
export const KIOSK_BODY_MISSING = "The twin didn't load on this screen.";

/** The one control: the whole screen, pressed to go on. */
export const KIOSK_NEXT = "Next moment of the day";

/** Which beat of how many, counted from one. */
export const kioskBeatCount = (index: number, total: number): string =>
  `${index + 1} of ${total}`;

/** Under the beat: what the twin now shows. */
export const kioskShows = (label: string): string => `The twin shows: ${label}.`;

/** Under a window's beat, beside its mark: what "Worth a look" means. */
export const KIOSK_WORTH_A_LOOK_NOTE =
  "A moment to look at, not a verdict on the person.";

/** Over the night's ring on a sleep beat. */
export const KIOSK_SCORE_TITLE = "Sleep score";

/** A sleep beat leads with the night: "Deep sleep · score 86". */
export const kioskSleepLine = (event: string, score: number): string =>
  `${event} · score ${score}`;

/** The tag on a worth-a-look card: its value is picked from the synthetic day's readings. */
export const KIOSK_WORKED_OUT = "worked out from synthetic readings";

/** Under the day strip: midnight, every six hours, midnight. */
export const KIOSK_STRIP_HOURS = ["00:00", "06:00", "12:00", "18:00", "24:00"] as const;

/** The attract loop: nobody is at the screen yet. */
export const KIOSK_ATTRACT = "Press anywhere to start";
export const KIOSK_ATTRACT_NOTE =
  "See one day of a synthetic person: sleep, heart rate and blood sugar, moment by moment, on the twin.";

/** The one control's name before a day starts. */
export const KIOSK_START = "Start the day";

/** Above a playing beat: what a press does, or how soon the kiosk goes back. */
export const kioskHintText = (hint: KioskHint): string => {
  switch (hint.kind) {
    case "next":
      return "Press anywhere for the next moment.";
    case "last":
      return "That was the last moment. Press to finish.";
    case "leaving":
      return `Going back to the start in ${hint.seconds} ${
        hint.seconds === 1 ? "second" : "seconds"
      }. Press to stay.`;
  }
};

/**
 * The anatomy's credit, above the footer line: the atlas the organs are drawn
 * from (`KioskTwin`'s `onAtlas`), BodyParts3D too when its vessels are
 * fitted into an HRA body. A short form of the pinned credits in
 * packages/anatomy/manifest.ts, so it fits under the card on a small portrait
 * screen: it still names the makers, the copyright, the licence and its
 * address, and that the models were changed, as CC BY 4.0 asks. The address
 * is plain text: a press anywhere on the kiosk moves the day on. Null until
 * the atlas has loaded.
 */
export const KIOSK_CREDIT_BODYPARTS3D =
  "BodyParts3D, © The Database Center for Life Science";
export const KIOSK_CREDIT_HRA = "HuBMAP Human Reference Atlas (humanatlas.io)";
export const KIOSK_CREDIT_LICENCE = "CC BY 4.0 (creativecommons.org/licenses/by/4.0)";
/** As NOTICE says: open-twin-xr changed the files, TwinLLM only places them. */
export const KIOSK_CREDIT_CHANGES = "changed by open-twin-xr";
/** BodyParts3D's vessels in an HRA body are fitted to it here. */
const VESSELS_FITTED = "vessels fitted by TwinLLM";

export const kioskAnatomyCredit = (atlasId: AtlasId | null): string | null => {
  if (atlasId === null) return null;
  if (ATLASES[atlasId].scheme !== "hra")
    return `Anatomy: ${KIOSK_CREDIT_BODYPARTS3D}; ${KIOSK_CREDIT_CHANGES}. ${KIOSK_CREDIT_LICENCE}.`;
  if (!kioskFullBodyVessels(atlasId))
    return `Anatomy: ${KIOSK_CREDIT_HRA}; ${KIOSK_CREDIT_CHANGES}. ${KIOSK_CREDIT_LICENCE}.`;
  return `Anatomy: ${KIOSK_CREDIT_HRA} and ${KIOSK_CREDIT_BODYPARTS3D}; ${KIOSK_CREDIT_CHANGES}, ${VESSELS_FITTED}. Both ${KIOSK_CREDIT_LICENCE}.`;
};

/** Who baked each demo body from ANNY, as NOTICE says. */
export const DEMO_BODY_BAKED_BY: Readonly<Record<DemoBake, string>> = {
  static: "open-twin-xr",
  rigged: "TwinLLM",
};

/**
 * The synthetic body's credit, beside its feet while it is drawn (#1283): a
 * short form of the credit in NOTICE and packages/anatomy/demo-bodies.ts. That
 * no person was scanned is said by the footer line.
 */
export const demoBodyCredit = (bake: DemoBake): string =>
  `Body: ANNY, NAVER LABS Europe / NAVER Corporation; baked by ${DEMO_BODY_BAKED_BY[bake]}. Apache-2.0 code, CC0 shapes derived from MakeHuman. arXiv:2511.03589.`;

/** Beside the microphone before anything is heard (#616). */
export const KIOSK_VOICE_HINT = "Hold the microphone and speak.";

/**
 * Small, under the help for someone who may be in danger: how the next person
 * goes on. Shown in the help's language and never read aloud. A press then
 * only closes the help (`kioskState`).
 */
export const KIOSK_CLOSE_HELP: Readonly<Record<SpeechLanguage, string>> = {
  en: "If you'd like to ask about something else, press anywhere to close this help.",
  de: "Wenn Sie etwas anderes fragen möchten, schließen Sie diese Hilfe mit einem Druck auf den Bildschirm.",
};

/**
 * What the speech service wrote down, shown until the next question. The
 * service sometimes puts its own quotation marks round the words; the kiosk
 * puts one pair.
 */
export const kioskHeard = (text: string): string =>
  `You said: “${text.trim().replace(/^["'“”„]+|["'“”„]+$/g, "")}”`;

/** Where the wake word is: waiting for it, heard and taking the question, writing it down. */
export type WakePhase = "idle" | "listening" | "writing";

/** The pill, always on screen while the kiosk listens for its wake word (#616). */
export const kioskWakePill = (phrase: string, phase: WakePhase = "idle"): string =>
  phase === "listening"
    ? `Heard “${phrase}”. Listening…`
    : phase === "writing"
      ? "Writing down what you said…"
      : `Listening for “${phrase}”`;

/** Under it: what listening means, the on-screen half of the sign at the stand. */
export const KIOSK_WAKE_NOTE =
  "Only those words are listened for. Nothing before them leaves this screen, and nothing is kept.";

/** After the wake word, while the question is spoken. */
export const KIOSK_WAKE_ASK = "Ask your question, then stop talking.";
