/**
 * Keeping focus inside Twin Recap's dialog (#1018): Tab from the last
 * control goes to the first, Shift+Tab from the first to the last; focus
 * that has slipped outside comes back in. Pure, so it is tested.
 */

/** Which control Tab should land on, or null to let the browser move as usual. */
export const trappedFocus = (
  count: number,
  current: number,
  back: boolean,
): number | null => {
  if (count === 0) return null;
  if (current < 0) return back ? count - 1 : 0;
  if (back && current === 0) return count - 1;
  if (!back && current === count - 1) return 0;
  return null;
};

export const FOCUSABLE =
  "a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex='-1'])";

/** "{title}, n of m": what the live region says when the card changes. */
export const cardAnnouncement = (title: string, index: number, count: number): string =>
  `${title}, ${index + 1} of ${count}`;

/**
 * Whether a new card takes keyboard focus: only when the person moved the
 * story themselves, or their focus was already in the card. A card that
 * moves on by itself never pulls focus from where the person left it.
 */
export const takesFocus = (byPerson: boolean, focusWasInCard: boolean): boolean =>
  byPerson || focusWasInCard;

/** Where Tab is kept: inside an open sheet, else inside the whole story. */
export const trapScope = <T>(sheet: T | null, story: T | null): T | null =>
  sheet ?? story;
