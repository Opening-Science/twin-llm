/**
 * Berk's one view on desktop (#984): the page stays still and only the cards
 * scroll. The row holding the body and the cards takes exactly the height the
 * screen leaves after the header above it and the replay bar and credits
 * below it, whatever the screen size.
 */

/** Below this the row would be too short to use; the page scrolls instead. */
export const MIN_ROW_PX = 192;
/** Where the row sits beside the body (the `@2xl/replay` container query). */
export const WIDE_PX = 672;

/** The row's height: what the scroll area holds, less what sits above and below. */
export const fitRowHeight = ({
  viewport,
  above,
  below,
}: Readonly<{ viewport: number; above: number; below: number }>): number =>
  Math.max(MIN_ROW_PX, Math.floor(viewport - above - below));

const scrollParent = (element: HTMLElement): HTMLElement => {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return document.scrollingElement as HTMLElement;
};

/** Keep `row` fitted to the screen; returns the cleanup. */
export const fitRowToScreen = (row: HTMLElement, section: HTMLElement): (() => void) => {
  const scroller = scrollParent(row);
  let frame = 0;
  const fit = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (section.offsetWidth < WIDE_PX) {
        row.style.removeProperty("height");
        return;
      }
      const box = scroller.getBoundingClientRect();
      const rowBox = row.getBoundingClientRect();
      const above = rowBox.top - box.top + scroller.scrollTop;
      const below = scroller.scrollHeight - (above + rowBox.height);
      row.style.setProperty(
        "height",
        `${fitRowHeight({ viewport: scroller.clientHeight, above, below })}px`,
      );
    });
  };
  const observer = new ResizeObserver(fit);
  observer.observe(scroller);
  // Whatever sits above or below the row can change height too.
  for (const child of section.children) if (child !== row) observer.observe(child);
  fit();
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    row.style.removeProperty("height");
  };
};
