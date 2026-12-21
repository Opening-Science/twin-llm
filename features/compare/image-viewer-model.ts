/**
 * Which picture the enlarged-image viewer shows (`image-viewer.tsx`): none,
 * or one of a prompt's images by place. Previous and next stop at the ends
 * rather than wrap, and a viewer whose image has gone shows nothing.
 */

export type ViewerState = Readonly<{ index: number; count: number }> | null;

/** The viewer open on image `index` of `count`, or shut when there is none. */
export const openViewer = (index: number, count: number): ViewerState =>
  count > 0 && index >= 0 && index < count ? { index, count } : null;

export const closeViewer = (): ViewerState => null;

export const hasPrevious = (state: ViewerState): boolean =>
  state !== null && state.index > 0;

export const hasNext = (state: ViewerState): boolean =>
  state !== null && state.index < state.count - 1;

export const previousImage = (state: ViewerState): ViewerState =>
  state !== null && hasPrevious(state) ? { ...state, index: state.index - 1 } : state;

export const nextImage = (state: ViewerState): ViewerState =>
  state !== null && hasNext(state) ? { ...state, index: state.index + 1 } : state;

/** Left and right arrows step through the images; other keys change nothing. */
export const viewerKey = (state: ViewerState, key: string): ViewerState =>
  key === "ArrowLeft"
    ? previousImage(state)
    : key === "ArrowRight"
      ? nextImage(state)
      : state;

/** The state against the images there are now: shut if its image has gone. */
export const fitViewer = (state: ViewerState, count: number): ViewerState =>
  state === null ? null : openViewer(state.index, count);

/** "Image 2 of 3" when there are several, else null. */
export const positionLabel = (state: ViewerState): string | null =>
  state !== null && state.count > 1
    ? `Image ${String(state.index + 1)} of ${String(state.count)}`
    : null;

/** The name of a thumbnail's button. */
export const enlargeLabel = (index: number): string =>
  `Enlarge image ${String(index + 1)}`;
