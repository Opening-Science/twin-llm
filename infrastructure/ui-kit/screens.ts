/**
 * The window widths of the design system (docs/design-system.md, "Screen
 * widths"), for the few things CSS cannot switch. Window widths are for the
 * shell only: the bar, the threads column, whether picture and panel sit side by
 * side. Inside a card or panel, use container queries instead.
 *
 * They are Tailwind's `md` (48rem, 768 px) and `lg` (64rem, 1024 px), and
 * globals.css writes them the same way, in the range form.
 */

export const TABLET_WIDTH = "48rem";
export const DESKTOP_WIDTH = "64rem";

/** A phone: narrower than 768 px. */
export const BELOW_TABLET = `(width < ${TABLET_WIDTH})`;

/** Narrower than 1024 px: phones and tablets. */
export const BELOW_DESKTOP = `(width < ${DESKTOP_WIDTH})`;

/** 1024 px and wider. */
export const DESKTOP_UP = `(width >= ${DESKTOP_WIDTH})`;
