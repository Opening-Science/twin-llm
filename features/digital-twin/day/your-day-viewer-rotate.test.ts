import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import { AUTO_ROTATE_SPEED } from "./your-day-viewer";

const read = (file: string) => readFileSync(join(import.meta.dir, file), "utf8");

describe("the viewer's slow turn (#1018)", () => {
  test("is off by default, so Your Day is unchanged", () => {
    expect(read("your-day-viewer.tsx")).toContain("autoRotate = false,");
    expect(read("replay/your-day-vitals-panel.tsx")).not.toContain("autoRotate");
  });

  test("a turning body is fitted to its bounding sphere; a still one keeps the box fit", () => {
    const source = read("your-day-viewer.tsx");
    expect(source).toContain(
      "autoRotate ? 2 * box.getBoundingSphere(new Sphere()).radius : null",
    );
    expect(source).toContain("0.9 * Math.min(height / size.y, width / size.x)");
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
