import {
  focusDepth,
  focusHighlights,
  twinFocus,
  type TwinFocusId,
} from "@/packages/anatomy/twin-focus";

import { type BeatFocus } from "../day/kiosk/beat-focus";

/**
 * Voice on the kiosk, part 2 (#616): a spoken organ turns the twin to it.
 * A fixed word list in English and German, with no language model, so
 * "show me my heart" or "zeig mir mein Herz" works with no network and no
 * GPU. Only whole words count, so "herzlich" never lights the heart.
 */

/** The words for each focus, in English and German, written without umlauts or ß. */
export const FOCUS_WORDS: Readonly<Partial<Record<TwinFocusId, readonly string[]>>> = {
  heart: ["heart", "hearts", "heartbeat", "herz", "herzen", "herzens", "herzschlag"],
  lung: ["lung", "lungs", "lunge", "lungen", "lungenflugel"],
  brain: ["brain", "brains", "gehirn", "gehirns", "hirn"],
  liver: ["liver", "leber"],
  kidney: ["kidney", "kidneys", "niere", "nieren"],
  pancreas: ["pancreas", "pankreas", "bauchspeicheldruse"],
  bloodvasculature: [
    "vessel",
    "vessels",
    "vein",
    "veins",
    "artery",
    "arteries",
    "blutgefass",
    "blutgefasse",
    "gefass",
    "gefasse",
    "ader",
    "adern",
    "vene",
    "venen",
    "arterie",
    "arterien",
  ],
  nervous: ["nerve", "nerves", "nerv", "nerven"],
  digestive: ["gut", "bowel", "bowels", "intestine", "intestines", "darm", "verdauung"],
  musculoskeletal: [
    "muscle",
    "muscles",
    "bone",
    "bones",
    "skeleton",
    "muskel",
    "muskeln",
    "knochen",
    "skelett",
  ],
  integumentary: ["skin", "haut"],
};

/** Lower case, umlauts and ß spelt out plainly, split into words. */
export const spokenWords = (text: string): readonly string[] =>
  text
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z]+/)
    .filter(Boolean);

const FOCUS_OF_WORD: ReadonlyMap<string, TwinFocusId> = new Map(
  Object.entries(FOCUS_WORDS).flatMap(([id, words]) =>
    (words ?? []).map((word) => [word, id as TwinFocusId] as const),
  ),
);

/** The first organ or system named in what was heard, or null. */
export const spokenFocusId = (text: string): TwinFocusId | null => {
  for (const word of spokenWords(text)) {
    const id = FOCUS_OF_WORD.get(word);
    if (id !== undefined) return id;
  }
  return null;
};

/** Highlight ids from speech start with this, so they never match a beat's. */
export const SPOKEN_FOCUS_PREFIX = "voice:";

/**
 * The twin's focus for a spoken organ, in the shape a beat's focus has. Each
 * question gets its own id (`turn`), so asking for the heart again turns
 * the twin back to it.
 */
export const spokenFocus = (id: TwinFocusId, turn: number): BeatFocus => ({
  id: `${SPOKEN_FOCUS_PREFIX}${turn}:${id}`,
  label: twinFocus(id).label,
  highlights: focusHighlights(id),
  depth: focusDepth(id),
});
