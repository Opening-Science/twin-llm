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
