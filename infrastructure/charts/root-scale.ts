/**
 * How much larger the page's root type is than the browser's 16 px default.
 * The booth panel doubles it (globals.css, #1054), so a chart that places rem-sized
 * words at pixel offsets inside its svg multiplies those offsets by this.
 * Anything unreadable, or smaller than the default, counts as 1: a chart never
 * draws tighter than it does on a desktop.
 */
export const ROOT_DEFAULT_PX = 16;

export const rootScale = (rootFontSize: string | null | undefined): number => {
  const px = Number.parseFloat(rootFontSize ?? "");
  if (!Number.isFinite(px) || px <= ROOT_DEFAULT_PX) return 1;
  return px / ROOT_DEFAULT_PX;
};
