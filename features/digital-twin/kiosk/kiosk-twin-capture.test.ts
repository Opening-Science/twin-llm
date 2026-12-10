import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

const read = (file: string) => readFileSync(join(import.meta.dir, file), "utf8");

describe("the twin's capture hook (#1018)", () => {
  test("is opt-in: the kiosk never passes it, so the kiosk is unchanged", () => {
    expect(read("kiosk-screen.tsx")).not.toContain("onCapture");
    expect(read("kiosk-twin.tsx")).toMatch(/\{onCapture \? \(\s*<CaptureHook/);
  });

  test("sets no context flag: it renders and reads in the same task", () => {
    expect(read("kiosk-twin.tsx")).not.toMatch(/preserveDrawingBuffer\s*[:=]/);
    expect(read("kiosk-twin.tsx")).toContain("gl.render(scene, camera);");
  });
});
