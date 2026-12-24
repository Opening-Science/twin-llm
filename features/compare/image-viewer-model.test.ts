import { describe, expect, test } from "bun:test";

import {
  closeViewer,
  enlargeLabel,
  fitViewer,
  hasNext,
  hasPrevious,
  nextImage,
  openViewer,
  positionLabel,
  previousImage,
  viewerKey,
} from "./image-viewer-model";

describe("image viewer state", () => {
  test("opens on the picture clicked, and not on one that is not there", () => {
    expect(openViewer(1, 3)).toEqual({ index: 1, count: 3 });
    expect(openViewer(3, 3)).toBeNull();
    expect(openViewer(-1, 3)).toBeNull();
    expect(openViewer(0, 0)).toBeNull();
  });

  test("next and previous stop at the ends", () => {
    const first = openViewer(0, 3);
    expect(hasPrevious(first)).toBe(false);
    expect(previousImage(first)).toEqual({ index: 0, count: 3 });
    const second = nextImage(first);
    expect(second).toEqual({ index: 1, count: 3 });
    const last = nextImage(second);
    expect(last).toEqual({ index: 2, count: 3 });
    expect(hasNext(last)).toBe(false);
    expect(nextImage(last)).toEqual(last);
    expect(previousImage(last)).toEqual({ index: 1, count: 3 });
  });

  test("arrow keys step through the images, other keys do nothing", () => {
    const state = openViewer(1, 3);
    expect(viewerKey(state, "ArrowRight")).toEqual({ index: 2, count: 3 });
    expect(viewerKey(state, "ArrowLeft")).toEqual({ index: 0, count: 3 });
    expect(viewerKey(state, "Enter")).toBe(state);
    expect(viewerKey(null, "ArrowRight")).toBeNull();
  });

  test("closes, and a shut viewer stays shut", () => {
    expect(closeViewer()).toBeNull();
    expect(nextImage(null)).toBeNull();
    expect(previousImage(null)).toBeNull();
    expect(hasNext(null)).toBe(false);
  });

  test("shuts when its image is no longer there", () => {
    expect(fitViewer(openViewer(2, 3), 2)).toBeNull();
    expect(fitViewer(openViewer(1, 3), 2)).toEqual({ index: 1, count: 2 });
    expect(fitViewer(null, 2)).toBeNull();
  });

  test("names the place only when there are several images", () => {
    expect(positionLabel(openViewer(1, 3))).toBe("Image 2 of 3");
    expect(positionLabel(openViewer(0, 1))).toBeNull();
    expect(positionLabel(null)).toBeNull();
    expect(enlargeLabel(0)).toBe("Enlarge image 1");
  });
});
