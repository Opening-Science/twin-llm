import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import { TWIN_RESIZE } from "./kiosk-twin";

describe("the kiosk twin's size", () => {
  test("follows the gliding stage without waiting for it to stop", () => {
    // Any wait restarts on each frame of the glide, so the body would jump at its end.
    expect(TWIN_RESIZE.debounce).toBe(0);
    const source = readFileSync(join(import.meta.dir, "kiosk-twin.tsx"), "utf8");
    expect(source).toContain("resize={TWIN_RESIZE}");
  });
});
