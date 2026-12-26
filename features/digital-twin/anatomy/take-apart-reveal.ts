/** A box's top and bottom on screen, in pixels. */
export type Span = Readonly<{ top: number; bottom: number }>;

/**
 * How far to scroll so `target` sits inside `area` with `pad` to spare:
 * negative scrolls up, positive down, 0 when it already fits. Taller than
 * the area, its top is shown.
 */
export const revealShift = (target: Span, area: Span, pad = 8): number => {
  const top = area.top + pad;
  const bottom = area.bottom - pad;
  if (target.top < top) return target.top - top;
  if (target.bottom > bottom) return Math.min(target.bottom - bottom, target.top - top);
  return 0;
};

/** Whether the node scrolls what does not fit in it, now or once it holds more. */
export const isScrollBox = (node: Element) =>
  /(auto|scroll)/.test(getComputedStyle(node).overflowY);

/** Whether the node is a scroll box with more in it than it shows. */
const scrolls = (node: Element) =>
  node.scrollHeight > node.clientHeight + 1 && isScrollBox(node);

/**
 * Brings the slider and its stop names on screen, clear of the pinned stage
 * (globals.css): first inside the panel's own scroll box, then the page.
 * Only up and down, so a thumb under a finger stays under it.
 */
export const revealBesideStage = (el: HTMLElement): void => {
  const stage = document.querySelector("[data-twin-hero-stage]");
  const page = document.scrollingElement;
  for (let node = el.parentElement; node; node = node.parentElement) {
    const outer = node === document.body || node === document.documentElement;
    if (!outer && !scrolls(node)) continue;
    const scroller = outer ? page : node;
    if (!scroller) break;
    const box = outer
      ? { top: 0, bottom: window.innerHeight }
      : node.getBoundingClientRect();
    let top = box.top;
    if (
      stage &&
      scroller.contains(stage) &&
      getComputedStyle(stage).position === "sticky"
    ) {
      const s = stage.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      // Pinned above the slider (one column), not beside it.
      if (s.left < r.right && s.right > r.left && s.top < r.top)
        top = Math.max(top, s.bottom);
    }
    const shift = revealShift(el.getBoundingClientRect(), {
      top,
      bottom: Math.min(box.bottom, window.innerHeight),
    });
    if (shift !== 0) scroller.scrollTop += shift;
    if (outer) break;
  }
};
