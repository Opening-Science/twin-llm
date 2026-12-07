import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import { AUTO_ROTATE_SPEED, fitZoom } from "./your-day-viewer";

const read = (file: string) => readFileSync(join(import.meta.dir, file), "utf8");

describe("the viewer's slow turn (#1018)", () => {
  test("is off by default, so Your Day is unchanged", () => {
    expect(read("your-day-viewer.tsx")).toContain("autoRotate = false,");
    expect(read("replay/your-day-vitals-panel.tsx")).not.toContain("autoRotate");
  });

  test("the capture hook is opt-in: Your Day never passes it, and no context flag is set", () => {
    expect(read("replay/your-day-vitals-panel.tsx")).not.toContain("onCapture");
    expect(read("your-day-viewer.tsx")).toContain("if (!onCapture) return;");
    expect(read("your-day-viewer.tsx")).not.toMatch(/preserveDrawingBuffer\s*[:=]/);
  });

  test("a still body keeps its box fit, so Your Day is unchanged", () => {
    expect(fitZoom({ x: 0.5, y: 1.8, z: 0.3 }, 300, 400, false)).toBeCloseTo(
      0.9 * Math.min(400 / 1.8, 300 / 0.5),
    );
  });

  test("a turning body never touches the frame at any angle, and fills most of its height", () => {
    const size = { x: 0.55, y: 1.75, z: 0.3 };
    const [width, height] = [300, 400];
    const zoom = fitZoom(size, width, height, true);
    for (let degrees = 0; degrees < 360; degrees += 5) {
      const turn = (degrees * Math.PI) / 180;
      const corners = [-1, 1].flatMap((sx) =>
        [-1, 1].map(
          (sz) => (sx * size.x * Math.cos(turn) + sz * size.z * Math.sin(turn)) / 2,
        ),
      );
      const halfWide = Math.max(...corners.map(Math.abs)) * zoom;
      expect(halfWide).toBeLessThanOrEqual(width / 2);
    }
    expect((size.y * zoom) / height).toBeGreaterThan(0.75);
  });

  test("never turns under reduced motion", () => {
    expect(read("your-day-viewer.tsx")).toContain(
      "const turning = autoRotate && !reducedMotion;",
    );
  });

  test("turns about once in 40 seconds (OrbitControls: speed 2 is one turn in 30 s)", () => {
    expect(
      60 / ((2 * AUTO_ROTATE_SPEED * Math.PI) / 60 / (2 * Math.PI)) / 60,
    ).toBeCloseTo(40, 0);
  });
});
