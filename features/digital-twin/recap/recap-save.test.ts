import { describe, expect, test } from "bun:test";

import { shareFileName, wrapLines } from "./recap-save";

describe("wrapLines", () => {
  const measure = (line: string) => line.length;

  test("fills each line with as many words as fit", () => {
    expect(wrapLines("8 of 10 nights over 7 h", 10, measure)).toEqual([
      "8 of 10",
      "nights",
      "over 7 h",
    ]);
  });

  test("a word longer than the line still gets its own line", () => {
    expect(wrapLines("Unbreakableword ok", 5, measure)).toEqual([
      "Unbreakableword",
      "ok",
    ]);
  });

  test("no words, no lines", () => {
    expect(wrapLines("   ", 10, measure)).toEqual([]);
  });
});

describe("shareFileName", () => {
  test("names the period and the card in plain characters", () => {
    expect(shareFileName("Where you moved", "30d")).toBe(
      "twin-recap-30d-where-you-moved.png",
    );
  });
});

describe("twinPlacement", () => {
  test("fits the twin's frame between the words and the line, centred, never stretched", async () => {
    const { twinPlacement, TWIN_BOX } = await import("./recap-save");
    const place = twinPlacement({ width: 300, height: 400 }, 1080);
    expect(place.height).toBe(TWIN_BOX.bottom - TWIN_BOX.top);
    expect(place.width / place.height).toBeCloseTo(300 / 400);
    expect(place.x + place.width / 2).toBeCloseTo(540);
  });

  test("starts below the big words when they run long", async () => {
    const { twinPlacement, TWIN_BOX } = await import("./recap-save");
    const place = twinPlacement({ width: 300, height: 400 }, 1080, 820);
    expect(place.y).toBeGreaterThanOrEqual(820);
    expect(place.y + place.height).toBeLessThanOrEqual(TWIN_BOX.bottom);
  });
});

describe("opaqueBounds", () => {
  test("finds the visible pixels and drops the empty frame", async () => {
    const { opaqueBounds } = await import("./recap-save");
    const width = 4;
    const height = 3;
    const data = new Uint8ClampedArray(width * height * 4);
    data[(1 * width + 2) * 4 + 3] = 255;
    expect(opaqueBounds({ width, height, data })).toEqual({
      x: 2,
      y: 1,
      width: 1,
      height: 1,
    });
    expect(
      opaqueBounds({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    ).toBeNull();
  });
});
