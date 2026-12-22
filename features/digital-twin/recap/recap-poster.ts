import { type RecapAccent, type RecapCard, savedOf, type ShareText } from "./recap-model";
import { type Poster } from "./recap-save";
import { maskNumbers } from "./recap-steps";

/**
 * What a saved or shared card says (#1018), with "Hide numbers" applied to
 * every line of it: kicker, big line, last line, the poster's title and its
 * tiles. Pure, so the masking is tested rather than trusted.
 */

export const shareTextOf = (text: ShareText, hidden: boolean): ShareText =>
  hidden
    ? {
        kicker: maskNumbers(text.kicker),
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
    kicker: mask(share.kicker),
    title: mask(card.persona ?? share.big),
    stats: card.stats.map((stat) => ({
      label: stat.label,
      value: mask(stat.value),
      color: colour(stat.accent),
    })),
  };
};
