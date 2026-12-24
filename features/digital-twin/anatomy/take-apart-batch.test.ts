import { describe, expect, test } from "bun:test";
import { BoxGeometry, Color, Matrix4, Vector3 } from "three";

import { buildTakeApartBatch, frameTracker, gridOnlyShown } from "./take-apart-batch";
import { type TakeApartPiece } from "./take-apart-pieces";

const piece = (
  name: string,
  layer: TakeApartPiece["layer"],
  at: [number, number, number],
  size: [number, number, number],
): TakeApartPiece => ({
  name,
  layer,
  geometry: new BoxGeometry(...size),
  home: new Vector3(...at),
  size: new Vector3(...size),
  colour: new Color("#e6dccb"),
  source: "bodyparts3d",
});

const pieces = [
  piece("body surface", "body", [0, 0.9, 0], [0.5, 1.8, 0.3]),
  piece("left femur", "bones", [0.1, 0.5, 0], [0.05, 0.45, 0.05]),
  piece("hyoid", "bones", [0, 1.5, 0.03], [0.02, 0.01, 0.01]),
  piece("heart", "organs", [0.02, 1.25, 0.03], [0.12, 0.13, 0.1]),
  piece("blood vessels", "vessels", [0, 0.9, 0], [0.45, 1.7, 0.2]),
];

const matrixOf = (batch: ReturnType<typeof buildTakeApartBatch>, id: number) =>
  batch.batch.getMatrixAt(id, new Matrix4());

describe("buildTakeApartBatch", () => {
  test("one batched piece per bone, organ and vessel tree; the surface on its own", () => {
    const built = buildTakeApartBatch(pieces, 1.6, new Color("#ffffff"));
    expect(built.count).toBe(4);
    expect(built.surface).not.toBeNull();
  });

  test("at 0 every piece is exactly home", () => {
    const built = buildTakeApartBatch(pieces, 1.6, new Color("#ffffff"));
    built.update(0.8);
    built.update(0);
    const at = new Vector3().setFromMatrixPosition(matrixOf(built, 0));
    expect(at.distanceTo(new Vector3(0.1, 0.5, 0))).toBeLessThan(1e-6); // stored as 32-bit floats
  });

  test("names say when a piece is shown at another size", () => {
    const built = buildTakeApartBatch(pieces, 1.6, new Color("#ffffff"));
    expect(built.nameOf(0)).toBe("left femur");
    expect(built.nameOf(1)).toBe("hyoid (shown larger than life)");
    expect(built.nameOf(3)).toBe("blood vessels (shown at half size)");
    expect(built.nameOf(99)).toBeNull();
  });

  test("the layer names stand under four figures, left to right", () => {
    const built = buildTakeApartBatch(pieces, 1.6, new Color("#ffffff"));
    const { body, bones, organs, vessels } = built.layerFeet;
    expect(body.x).toBeLessThan(bones.x);
    expect(bones.x).toBeLessThan(organs.x);
    expect(organs.x).toBeLessThan(vessels.x);
  });

  test("a narrow window gives a narrower, taller grid", () => {
    const many = [
      ...pieces,
      ...Array.from({ length: 30 }, (_, i) =>
        piece(`rib ${i}`, "bones", [0, 1.2, 0], [0.2 - i * 0.004, 0.03, 0.02]),
      ),
    ];
    const built = buildTakeApartBatch(many, 1.6, new Color("#ffffff"));
    const wide = built.frames().pieces;
    built.layout(0.5);
    const narrow = built.frames().pieces;
    const ratio = (b: typeof wide) => (b.max.x - b.min.x) / (b.max.y - b.min.y);
    expect(ratio(narrow)).toBeLessThan(ratio(wide));
  });
});

describe("a piece shown only in the grid (the eyes' nerves)", () => {
  test("hidden through the layers, whole by the grid", () => {
    expect(gridOnlyShown(0)).toBe(0);
    expect(gridOnlyShown(0.5)).toBe(0);
    expect(gridOnlyShown(0.6)).toBe(0);
    expect(gridOnlyShown(0.7)).toBeGreaterThan(0);
    expect(gridOnlyShown(0.75)).toBe(1);
    expect(gridOnlyShown(1)).toBe(1);
  });
});

describe("the layers frame", () => {
  test("holds every figure where it stands, even for a body off the atlas's middle", () => {
    const off = pieces.map((p) => ({ ...p, home: p.home.clone().setX(p.home.x + 0.6) }));
    const built = buildTakeApartBatch(off, 1.6, new Color("#ffffff"));
    built.update(0.5);
    const frame = built.frames().layers;
    for (let id = 0; id < built.count; id++) {
      const at = new Vector3().setFromMatrixPosition(matrixOf(built, id));
      expect(at.x).toBeGreaterThanOrEqual(frame.min.x - 1e-6);
      expect(at.x).toBeLessThanOrEqual(frame.max.x + 1e-6);
    }
    const surfaceAt = built.surface?.position.x ?? Number.NaN;
    expect(surfaceAt - 0.25).toBeGreaterThanOrEqual(frame.min.x - 1e-6);
    expect(surfaceAt + 0.25).toBeLessThanOrEqual(frame.max.x + 1e-6);
  });
});

describe("the frames follow the atlas root", () => {
  test("measured again when the root moves after the first measure, not when it stays", () => {
    const built = buildTakeApartBatch(pieces, 1.6, new Color("#ffffff"));
    const tracker = frameTracker(built);
    const first = tracker.measure(new Matrix4(), 1);
    expect(first).not.toBeNull();
    expect(tracker.measure(new Matrix4(), 1)).toBeNull();
    // The root settles 0.3 m to the side and at 1.1 times the size (still loading before).
    const moved = new Matrix4()
      .makeTranslation(0.3, 0, 0)
      .multiply(new Matrix4().makeScale(1.1, 1.1, 1.1));
    const second = tracker.measure(moved, 1);
    expect(second).not.toBeNull();
    const want = first?.layers.clone().applyMatrix4(moved);
    expect(second?.layers.min.distanceTo(want?.min ?? new Vector3())).toBeLessThan(1e-9);
    expect(second?.layers.max.distanceTo(want?.max ?? new Vector3())).toBeLessThan(1e-9);
    expect(tracker.measure(moved, 1)).toBeNull();
    // A new grid layout is measured again too.
    expect(tracker.measure(moved, 2)).not.toBeNull();
  });
});
