import { RECAP_COPY } from "./recap-copy";
import { CATEGORY_TOKEN } from "@/infrastructure/charts/category-token";

import { type RecapAccent, type RecapCard, savedOf, type ShareText } from "./recap-model";
import { type Poster } from "./recap-save";
import { maskNumbers } from "./recap-steps";

/**
 * The custom property each accent reads for the saved poster, from the chart
 * kit's table, so the PNG's colour is the card's on screen.
 */
export const ACCENT_TOKEN: Readonly<Record<RecapAccent, string>> = {
  sleep: `--${CATEGORY_TOKEN.sleep}`,
  heart: `--${CATEGORY_TOKEN.heart}`,
  activity: `--${CATEGORY_TOKEN.activity}`,
  vitals: `--${CATEGORY_TOKEN.vitals}`,
  none: "--foreground",
};

/**
 * What a saved or shared card says (#1018), with "Hide numbers" applied to
 * every line of it: big line, last line, the poster's title and its tiles,
 * and the kicker but for its period. Pure, so the masking is tested rather than trusted.
 */

const PERIOD_WORDS: readonly string[] = Object.values(RECAP_COPY.periodWord);

/**
 * A kicker with Hide numbers on: the period ("last 30 days") is how long the
 * recap covers, not a reading, so it stays; any other digit becomes a dot.
 */
export const maskKicker = (kicker: string): string => {
  const kept = PERIOD_WORDS.filter((word) => /\d/.test(word))
    .flatMap((word) => {
      const at = kicker.toLowerCase().indexOf(word);
      return at < 0 ? [] : [{ at, end: at + word.length }];
    })
    .sort((a, b) => a.at - b.at);
  let out = "";
  let from = 0;
  for (const { at, end } of kept) {
    if (at < from) continue;
    out += maskNumbers(kicker.slice(from, at)) + kicker.slice(at, end);
    from = end;
  }
  return out + maskNumbers(kicker.slice(from));
};

export const shareTextOf = (text: ShareText, hidden: boolean): ShareText =>
  hidden
    ? {
        kicker: maskKicker(text.kicker),
        big: maskNumbers(text.big),
        line: maskNumbers(text.line),
        ...(text.detail === undefined ? {} : { detail: maskNumbers(text.detail) }),
        ...(text.pictureNote === undefined ? {} : { pictureNote: text.pictureNote }),
      }
    : text;

/** The closing card's poster, or null for any other card. */
export const posterFor = (
  card: RecapCard,
  hidden: boolean,
  colour: (accent: RecapAccent) => string,
): Poster | null => {
  if (card.kind !== "share") return null;
  const mask = (text: string) => (hidden ? maskNumbers(text) : text);
  const { share } = savedOf(card);
  return {
    kicker: hidden ? maskKicker(share.kicker) : share.kicker,
    title: mask(card.persona ?? share.big),
    stats: card.stats.map((stat) => ({
      label: stat.label,
      value: mask(stat.value),
      color: colour(stat.accent),
    })),
  };
};
