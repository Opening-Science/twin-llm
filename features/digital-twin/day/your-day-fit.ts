/** Where the row sits beside the body (the `@2xl/replay` container query). */
export const WIDE_PX = 672;
const MEASURED_SPACE = "--your-day-measured-space";

/** The row's height: what the scroll area holds, less what sits above and below. */
export const availableRowHeight = ({
  viewport,
  above,
  below,
}: Readonly<{ viewport: number; above: number; below: number }>): number =>
  Math.max(0, Math.floor(viewport - above - below));

const scrollParent = (element: HTMLElement): HTMLElement => {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return document.scrollingElement as HTMLElement;
};

/** Pass the available space to CSS, which reserves at least two chart rows. */
export const fitRowToScreen = (row: HTMLElement, section: HTMLElement): (() => void) => {
  const scroller = scrollParent(row);
  let frame = 0;
  const fit = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (section.offsetWidth < WIDE_PX) {
        row.style.removeProperty(MEASURED_SPACE);
        return;
      }
      const box = scroller.getBoundingClientRect();
      const rowBox = row.getBoundingClientRect();
      const above = rowBox.top - box.top + scroller.scrollTop;
      const below = scroller.scrollHeight - (above + rowBox.height);
      row.style.setProperty(
        MEASURED_SPACE,
        `${availableRowHeight({ viewport: scroller.clientHeight, above, below })}px`,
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
    row.style.removeProperty(MEASURED_SPACE);
  };
};
