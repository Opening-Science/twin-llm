import { describe, expect, test } from "bun:test";
import { Quaternion, Vector3 } from "three";

import {
  flatLay,
  gridPlaces,
  type GridItem,
  LAYER_GAP_M,
  layerShifts,
  LAYERS_HOLD,
  MIN_SHOWN_M,
  nearestStop,
  phase,
  type PieceMotion,
  poseAt,
  type PoseTarget,
  STOPS,
  surfaceOpacity,
  VESSELS_SHOWN,
  waiting,
} from "./take-apart";

const box = (minX: number, maxX: number) => ({
  min: new Vector3(minX, 0, -0.1),
  max: new Vector3(maxX, 1.7, 0.1),
});
const pose = (): PoseTarget => ({ position: new Vector3(), turn: new Quaternion() });

const piece = (over: Partial<PieceMotion> = {}): PieceMotion => ({
  layer: "bones",
  home: new Vector3(0.1, 1.2, 0.02),
  layered: new Vector3(-0.6, 1.2, 0.02),
  grid: new Vector3(1, 2, 0),
  flat: new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 1),
  shown: 2,
  order: 0.5,
  ...over,
});

describe("layerShifts", () => {
  test("the four figures stand side by side with even gaps between their real outlines", () => {
    const outlines = {
      body: box(-0.4, 0.4),
      bones: box(-0.35, 0.35),
      organs: box(-0.15, 0.2),
      vessels: box(-0.3, 0.3),
    };
    const { shift, width } = layerShifts(outlines);
    const placed = (["body", "bones", "organs", "vessels"] as const).map(
      (l) => [outlines[l].min.x + shift[l], outlines[l].max.x + shift[l]] as const,
    );
    for (let i = 1; i < placed.length; i++)
      expect(placed[i]![0] - placed[i - 1]![1]).toBeCloseTo(LAYER_GAP_M, 9);
    expect(placed[0]![0]).toBeCloseTo(-width / 2, 9);
    expect(placed[3]![1]).toBeCloseTo(width / 2, 9);
  });
});

describe("flatLay", () => {
  const rod = (axis: Vector3, bend: number) => {
    const out: number[] = [];
    for (let i = -20; i <= 20; i++) {
      const s = i / 20;
      const p = axis
        .clone()
        .multiplyScalar(s * 0.15)
        .add(
          new Vector3(0, 0, 0).addScaledVector(
            new Vector3(-axis.y, axis.x, 0).normalize(),
            bend * s * s,
          ),
        );
      out.push(p.x, p.y, p.z, p.x, p.y, p.z + 0.004);
    }
    // centre it
    const n = out.length / 3,
      c = [0, 0, 0];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k]! += out[i * 3 + k]! / n;
    return out.map((v, i) => v - c[i % 3]!);
  };

  test("lays a piece's longest side across and its next side up", () => {
    const { turn, width, height } = flatLay(
      rod(new Vector3(0.3, 1, 0.2).normalize(), 0.03),
    );
    expect(width).toBeGreaterThan(0.29);
    expect(height).toBeLessThan(width);
    const across = new Vector3(0.3, 1, 0.2).normalize().applyQuaternion(turn);
    expect(Math.abs(across.x)).toBeGreaterThan(0.99);
  });

  test("alike pieces turned differently lie the same way", () => {
    const a = flatLay(rod(new Vector3(1, 0.2, 0).normalize(), 0.03));
    const b = flatLay(rod(new Vector3(-0.2, 1, 0).normalize(), 0.03));
    // the bend's direction after laying flat agrees
    const bendA = new Vector3(-0.2, 1, 0).normalize().applyQuaternion(a.turn);
    const bendB = new Vector3(-1, -0.2, 0).normalize().applyQuaternion(b.turn);
    expect(Math.sign(bendA.y)).toBe(Math.sign(bendB.y));
  });
});

describe("gridPlaces", () => {
  const items: GridItem[] = [
    { layer: "vessels", width: 1.6, height: 0.5, size: 1.7 },
    ...Array.from({ length: 60 }, (_, i): GridItem => ({
      layer: "bones",
      width: 0.45 - i * 0.007,
      height: 0.05,
      size: 0.46 - i * 0.007,
    })),
    ...Array.from({ length: 20 }, (_, i): GridItem => ({
      layer: "organs",
      width: 0.2 - i * 0.008,
      height: 0.15,
      size: 0.25 - i * 0.008,
    })),
  ];

  for (const aspect of [16 / 10, 1, 375 / 700]) {
    test(`fits a window ${aspect.toFixed(2)} wide per unit high: no piece past either side`, () => {
      const { places, width, height } = gridPlaces(items, aspect);
      expect(width / height).toBeLessThanOrEqual(aspect * 1.05);
      places.forEach((p, i) => {
        const half = (items[i]!.width * p.shown) / 2;
        expect(p.x - half).toBeGreaterThanOrEqual(-width / 2 - 1e-9);
        expect(p.x + half).toBeLessThanOrEqual(width / 2 + 1e-9);
      });
    });
  }

  test("vessels first, then bones, then organs, each largest first, top to bottom", () => {
    const { places } = gridPlaces(items, 1.6);
    expect(places[0]!.y).toBeGreaterThan(Math.max(...places.slice(1).map((p) => p.y)));
    const bones = places.slice(1, 61),
      organs = places.slice(61);
    expect(Math.min(...bones.map((p) => p.y))).toBeGreaterThan(
      Math.max(...organs.map((p) => p.y)),
    );
    expect(bones[0]!.y).toBeGreaterThanOrEqual(bones[59]!.y);
  });

  test("small pieces are shown at least MIN_SHOWN_M long; the vessel tree at half size", () => {
    const { places } = gridPlaces(
      [...items, { layer: "bones", width: 0.008, height: 0.006, size: 0.01 }],
      1.6,
    );
    expect(places[0]!.shown).toBe(VESSELS_SHOWN);
    expect(places.at(-1)!.shown * 0.008).toBeCloseTo(MIN_SHOWN_M, 9);
    expect(places[1]!.shown).toBe(1);
  });
});

describe("the slider", () => {
  test("rests on the layers around its middle stop, so the label sits where the view is", () => {
    for (const t of [LAYERS_HOLD[0], STOPS.layers, LAYERS_HOLD[1] - 1e-6])
      expect(phase(t)).toEqual({ half: 0, u: 1 });
    expect(phase(0)).toEqual({ half: 0, u: 0 });
    expect(phase(1)).toEqual({ half: 1, u: 1 });
  });

  test("reduced motion moves between the three stops only", () => {
    expect(nearestStop(0.1)).toBe("body");
    expect(nearestStop(0.4)).toBe("layers");
    expect(nearestStop(0.6)).toBe("layers");
    expect(nearestStop(0.9)).toBe("pieces");
  });

  test("at 0 every piece is exactly home: no turn, no scale, no dimming", () => {
    const p = piece();
    const at = poseAt(p, 0, pose());
    expect(at.position.equals(p.home)).toBe(true);
    expect(at.turn.equals(new Quaternion())).toBe(true);
    expect(at.scale).toBe(1);
    expect(at.dim).toBe(0);
  });

  test("dragging back after going all the way rebuilds the body exactly", () => {
    const p = piece();
    const out = pose();
    let last = poseAt(p, 0.3, out);
    for (const t of [0.5, 0.8, 1, 0.7, 0.45, 0.2, 0]) last = poseAt(p, t, out);
    expect(last.position.equals(p.home)).toBe(true);
    expect(last.turn.equals(new Quaternion())).toBe(true);
    expect(last.scale).toBe(1);
  });

  test("in the first half a layer moves as one figure: all its pieces are equally far along", () => {
    const a = poseAt(piece({ order: 0 }), 0.2, pose());
    const b = poseAt(piece({ order: 1 }), 0.2, pose());
    expect(a.position.distanceTo(b.position)).toBeLessThan(1e-12);
  });

  test("at the last stop every piece lies flat in its grid place, at its shown size", () => {
    const p = piece();
    const at = poseAt(p, 1, pose());
    expect(at.position.distanceTo(p.grid)).toBeLessThan(1e-9);
    expect(at.turn.angleTo(p.flat)).toBeLessThan(1e-6);
    expect(at.scale).toBeCloseTo(p.shown, 9);
  });

  test("organs and vessels wait back and dimmed while the bones settle, then come forward", () => {
    expect(waiting("organs", 0.3)).toBeGreaterThan(0.9);
    expect(waiting("vessels", 0.6)).toBeGreaterThan(0.9);
    expect(waiting("organs", 0.5)).toBe(0);
    expect(waiting("bones", 0.3)).toBe(0);
  });

  test("the body surface: faint inside, solid alone, gone before the bones settle", () => {
    expect(surfaceOpacity(0)).toBeCloseTo(0.12, 9);
    expect(surfaceOpacity(0.5)).toBe(1);
    expect(surfaceOpacity(0.7)).toBe(0);
  });
});
