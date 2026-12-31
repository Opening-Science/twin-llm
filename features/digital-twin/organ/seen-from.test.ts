import { describe, expect, test } from "bun:test";
import { BoxGeometry, Mesh, Raycaster, Vector3 } from "three";

import { type DrawnPart, hasTurned, seenFrom } from "./seen-from";

type At = readonly [number, number, number];

/** A box of many points, so it is seen in many cells. */
const box = (id: string | null, at: At, size: At = [1, 1, 1], fine = 30): DrawnPart => {
  const mesh = new Mesh(new BoxGeometry(...size, fine, fine, fine));
  mesh.position.set(...at);
  mesh.updateMatrixWorld(true);
  return { id, mesh };
};

const names = (parts: readonly DrawnPart[], [x, y, z]: At) =>
  seenFrom(parts)({ x, y, z }).map((anchor) => anchor.id);

describe("a reader who turns the organ", () => {
  /** The eye, `degrees` round an organ that stands well away from the scene's origin. */
  const target = new Vector3(0, 0.2, 4.7);
  const eyeAt = (degrees: number, distance: number) =>
    new Vector3(
      distance * Math.sin((degrees / 180) * Math.PI),
      -distance * Math.cos((degrees / 180) * Math.PI),
      0,
    ).add(target);

  test("gets the dots anew every five degrees or so, near by and further off", () => {
    for (const distance of [0.7, 1, 1.8, 4]) {
      const before = eyeAt(40, distance);
      expect(hasTurned(before, eyeAt(40, distance), target)).toBe(false);
      expect(hasTurned(before, eyeAt(44, distance), target)).toBe(false);
      expect(hasTurned(before, eyeAt(46, distance), target)).toBe(true);
    }
  });

  test("gets them anew when coming nearer", () => {
    expect(hasTurned(eyeAt(40, 1.8), eyeAt(40, 1.5), target)).toBe(true);
  });
});

describe("the dots a reader sees", () => {
  // The face looks towards −y: the front part hides the back part from there.
  const row = [box("front", [0, -1, 0]), box("back", [0, 1, 0]), box(null, [0, 3, 0])];

  test("are only on what can be seen from where the reader's eye is", () => {
    expect(names(row, [0, -10, 0])).toEqual(["front"]);
    expect(names(row, [10, 1, 0])).toEqual(["front", "back"]);
    // From behind, the part without a name hides both.
    expect(names(row, [0, 10, 0])).toEqual([]);
  });

  test("are not on a part that rises behind another only for a reader far away", () => {
    // The far wall is the taller one, yet from near by the front one covers it.
    const walls = [
      box("near", [0, 0, 0], [4, 0.2, 2]),
      box("far", [0, 4, 0], [4, 0.2, 2.6]),
    ];
    expect(names(walls, [0, -200, 0])).toEqual(["near", "far"]);
    expect(names(walls, [0, -4, 0])).toEqual(["near"]);
  });

  test("point at their own part, from every side", () => {
    const parts = [
      ...row,
      box("low", [0.8, 0, -1], [1, 3, 0.6]),
      box("small", [0.4, -1.6, 0.4], [0.4, 0.4, 0.4]),
    ];
    const look = seenFrom(parts);
    for (let turn = 0; turn < 24; turn += 1) {
      for (const height of [-4, 0, 4]) {
        const angle = (turn / 24) * 2 * Math.PI;
        const eye = new Vector3(6 * Math.sin(angle), -6 * Math.cos(angle), height);
        const dots = look(eye);
        expect(dots.length).toBeGreaterThan(0);
        for (const { id, position } of dots) {
          const ray = new Vector3(...position).sub(eye).normalize();
          const [hit] = new Raycaster(eye, ray).intersectObjects(
            parts.map((part) => part.mesh),
          );
          // On an outline the line may just miss its own part; nothing may be before it.
          if (!hit || hit.distance > eye.distanceTo(new Vector3(...position)) - 1e-4)
            continue;
          expect(parts.find((part) => part.mesh === hit.object)?.id).toBe(id);
        }
      }
    }
  });

  test("are not on what a large triangle covers between its corners", () => {
    // Two triangles a side: seen from the front only their corners are points.
    const parts = [box("wall", [0, 0, 0], [4, 0.1, 4], 1), box("behind", [0, 2, 0])];
    expect(names(parts, [0, -10, 0])).toEqual(["wall"]);
  });

  test("are on what lies inside a part of glass, and on the glass if it has a name", () => {
    const inside = box("inside", [0, 0, 0]);
    const shell = (id: string | null, glass: boolean) => ({
      ...box(id, [0, 0, 0], [3, 3, 3], 40),
      glass,
    });
    expect(names([shell("shell", false), inside], [9, 0, 0])).toEqual(["shell"]);
    expect(names([shell("shell", true), inside], [9, 0, 0])).toEqual(["shell", "inside"]);
    expect(names([shell(null, true), inside], [9, 0, 0])).toEqual(["inside"]);
  });

  test("lie on the surface that faces the reader, near its middle", () => {
    const front = seenFrom(row)({ x: 10, y: 1, z: 0 })[0]!;
    expect(front.position[0]).toBeCloseTo(0.5, 5);
    expect(Math.abs(front.position[1] + 1)).toBeLessThan(0.2);
    expect(Math.abs(front.position[2])).toBeLessThan(0.2);
  });

  test("are none where nothing is drawn", () => {
    expect(seenFrom([])({ x: 1, y: 0, z: 0 })).toEqual([]);
  });
});
