import { describe, expect, test } from "bun:test";

import {
  base64OfDataUrl,
  IMAGE_FILE_TOO_LARGE_NOTICE,
  IMAGE_KIND_NOTICE,
  IMAGE_LIMIT_NOTICE,
  imageSource,
  scaledSize,
  takeImageFiles,
} from "./image-attach";

/** Which picked or pasted files the prompt bar reads, and the size it draws them at. */

const file = (type: string, size = 1000) => ({ type, size });
const MB = 1024 * 1024;

describe("takeImageFiles", () => {
  test("PNG, JPEG and WebP are taken in order", () => {
    const files = [file("image/png"), file("image/jpeg"), file("image/webp")];
    expect(takeImageFiles(files, 0)).toEqual({ take: files, notice: null });
  });

  test("another kind is left out with a notice", () => {
    const png = file("image/png");
    expect(takeImageFiles([file("image/gif"), png, file("application/pdf")], 0)).toEqual({
      take: [png],
      notice: IMAGE_KIND_NOTICE,
    });
  });

  test("a file over 20 MB is left out before it is read", () => {
    const fits = file("image/jpeg", 20 * MB);
    expect(takeImageFiles([fits, file("image/jpeg", 20 * MB + 1)], 0)).toEqual({
      take: [fits],
      notice: IMAGE_FILE_TOO_LARGE_NOTICE,
    });
  });

  test("never more than four in all", () => {
    const files = [file("image/png"), file("image/png"), file("image/png")];
    expect(takeImageFiles(files, 2)).toEqual({
      take: files.slice(0, 2),
      notice: IMAGE_LIMIT_NOTICE,
    });
    expect(takeImageFiles(files, 4)).toEqual({ take: [], notice: IMAGE_LIMIT_NOTICE });
  });
});

describe("scaledSize", () => {
  test("an image within 1568 pixels keeps its size", () => {
    expect(scaledSize(1568, 900)).toEqual({ width: 1568, height: 900 });
  });

  test("a larger one is scaled so its long side is 1568", () => {
    expect(scaledSize(4032, 3024)).toEqual({ width: 1568, height: 1176 });
    expect(scaledSize(3000, 6000)).toEqual({ width: 784, height: 1568 });
  });
});

test("base64OfDataUrl keeps only the bytes", () => {
  expect(base64OfDataUrl("data:image/jpeg;base64,/9j/4AAQ")).toBe("/9j/4AAQ");
});

test("imageSource is the data URL base64OfDataUrl reads back", () => {
  const url = imageSource({ mediaType: "image/jpeg", data: "/9j/4AAQ" });
  expect(url).toBe("data:image/jpeg;base64,/9j/4AAQ");
  expect(base64OfDataUrl(url)).toBe("/9j/4AAQ");
});
