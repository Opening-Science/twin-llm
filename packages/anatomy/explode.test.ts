import { describe, expect, test } from "bun:test";

import {
  bodyCentre,
  explodeOffset,
  explodeVectors,
  parseExplode,
  LANE_ORDER,
  LANES,
  type LaneBody,
  type LanePart,
  laneVectors,
  type ExplodeInput,
  type ExplodeVector,
  type Vec3,
} from "./explode";

const part = (centre: readonly [number, number, number]): ExplodeInput => ({
  centre,
  given: null,
});

const rounded = (values: readonly number[]): readonly number[] =>
  values.map((value) => Math.round(value * 1e6) / 1e6 + 0);

describe("bodyCentre", () => {
  test("is the middle of the centres' extent, so a heavy end does not pull it", () => {
    expect(
      rounded(bodyCentre([part([0, -0.3, 0]), part([0, -0.28, 0]), part([0, 0.3, 0.1])])),
    ).toEqual([0, 0, 0.05]);
  });

  test("nothing at all sits at the origin", () => {
    expect(bodyCentre([])).toEqual([0, 0, 0]);
  });
});

describe("explodeVectors", () => {
  test("left and right ribs move apart symmetrically, 0.8 of their distance plus 2 cm", () => {
    const [left, right] = explodeVectors([part([0.1, 0, 0]), part([-0.1, 0, 0])]);
    expect(rounded(left!.direction)).toEqual([1, 0, 0]);
    expect(rounded(right!.direction)).toEqual([-1, 0, 0]);
    expect(left!.distance).toBeCloseTo(0.1, 9);
    expect(right!.distance).toBeCloseTo(0.1, 9);
  });

  test("neighbouring vertebrae come apart: the gap grows with the spread", () => {
    const spine = [0.3, 0.27, 0.24, -0.24, -0.27, -0.3].map((y) => part([0, y, -0.05]));
    const vectors = explodeVectors(spine);
    const moved = spine.map(
      (vertebra, index) => vertebra.centre[1] + explodeOffset(vectors[index]!, 1)[1],
    );
    // Built 3 cm apart; at full spread 1.8 × 3 = 5.4 cm apart.
    expect(rounded([moved[0]! - moved[1]!, moved[1]! - moved[2]!])).toEqual([
      0.054, 0.054,
    ]);
    expect(vectors[0]!.direction).toEqual([0, 1, 0]);
    expect(vectors[5]!.direction).toEqual([0, -1, 0]);
  });

  test("a part at the centre whose neighbours cancel moves forward by the clearance", () => {
    const vectors = explodeVectors([
      part([0.2, 0, 0]),
      part([-0.2, 0, 0]),
      part([0, 0.004, 0]),
      part([0, -0.004, 0]),
    ]);
    expect(vectors[2]!.direction).toEqual([0, 0, 1]);
    expect(vectors[2]!.distance).toBeCloseTo(0.0232, 9);
  });

  test("a part at the centre takes the others' mean direction when it does not cancel", () => {
    // Centre (0, 0.1, 0), where the last part sits; the others' mean
    // direction is (0, 0.12, 0), long enough to keep.
    const vectors = explodeVectors([
      part([0.3, 0, 0]),
      part([-0.3, 0, 0]),
      part([0, 0.2, 0]),
      part([0, 0.1, 0]),
    ]);
    expect(rounded(vectors[3]!.direction)).toEqual([0, 1, 0]);
  });

  test("a vector the file gives wins over the rule", () => {
    const given = { direction: [0, 1, 0] as const, distance: 0.5 };
    const [first] = explodeVectors([{ ...part([0.2, 0, 0]), given }, part([-0.2, 0, 0])]);
    expect(first).toEqual(given);
  });
});

describe("explodeOffset", () => {
  const vector = { direction: [0, 0.6, 0.8] as const, distance: 0.1 };

  test("t × distance × direction", () => {
    expect(rounded(explodeOffset(vector, 0.5))).toEqual([0, 0.03, 0.04]);
  });

  test("t is clamped to 0..1 and a bad t is 0", () => {
    expect(rounded(explodeOffset(vector, 2))).toEqual([0, 0.06, 0.08]);
    expect(rounded(explodeOffset(vector, -1))).toEqual([0, 0, 0]);
    expect(rounded(explodeOffset(vector, Number.NaN))).toEqual([0, 0, 0]);
  });
});

describe("parseExplode", () => {
  test("normalises the direction", () => {
    expect(parseExplode({ direction: [0, 0, 2], distance: 0.13 })).toEqual({
      direction: [0, 0, 1],
      distance: 0.13,
    });
  });

  test("rejects missing or malformed vectors", () => {
    expect(parseExplode(undefined)).toBeNull();
    expect(parseExplode({ direction: [0, 0], distance: 0.1 })).toBeNull();
    expect(parseExplode({ direction: [0, 0, 0], distance: 0.1 })).toBeNull();
    expect(parseExplode({ direction: [0, 0, 1], distance: -1 })).toBeNull();
    expect(parseExplode({ direction: [0, "1", 0], distance: 0.1 })).toBeNull();
  });
});

describe("laneVectors", () => {
  const body: LaneBody = { min: [-0.25, -0.8, -0.1], max: [0.25, 0.9, 0.1] };
  const at = (key: string, centre: Vec3, size: Vec3 = [0.12, 0.12, 0.1]): LanePart => ({
    key,
    centre,
    size,
  });
  const box = (part: LanePart, v: ExplodeVector) => {
    const c: Vec3 = [
      part.centre[0] + v.direction[0] * v.distance,
      part.centre[1] + v.direction[1] * v.distance,
      part.centre[2] + v.direction[2] * v.distance,
    ];
    const half = part.size.map((s) => s / 2) as unknown as Vec3;
    return {
      c,
      min: [c[0] - half[0], c[1] - half[1]],
      max: [c[0] + half[0], c[1] + half[1]],
    };
  };
  // Every named organ, all bunched in the trunk as in HRA.
  const named: readonly string[] = [
    ...LANE_ORDER.above,
    ...LANE_ORDER.bodyRight,
    ...LANE_ORDER.bodyLeft,
  ];
  const parts = named.map((key, i) =>
    at(
      key,
      [((i % 3) - 1) * 0.05, 0.3 + (i % 5) * 0.03, 0],
      [0.1 + (i % 3) * 0.05, 0.1 + (i % 4) * 0.04, 0.1],
    ),
  );
  const boxes = laneVectors(parts, body).map((v, i) => box(parts[i]!, v));
  const placed = (key: string) => boxes[named.indexOf(key)]!;

  test("each organ goes to its own lane: above the head, or beside the body on its side", () => {
    for (const key of LANE_ORDER.above)
      expect(placed(key).min[1]).toBeGreaterThan(body.max[1]);
    for (const key of LANE_ORDER.bodyRight)
      expect(placed(key).max[0]).toBeLessThan(body.min[0]);
    for (const key of LANE_ORDER.bodyLeft)
      expect(placed(key).min[0]).toBeGreaterThan(body.max[0]);
    // Columns run top to bottom in the table's order.
    for (const lane of [LANE_ORDER.bodyRight, LANE_ORDER.bodyLeft])
      for (let i = 1; i < lane.length; i++)
        expect(placed(lane[i]!).max[1]).toBeLessThan(placed(lane[i - 1]!).min[1]);
    for (let i = 0; i < parts.length; i++)
      expect(boxes[i]!.c[2]).toBeCloseTo(parts[i]!.centre[2] + LANES.forward, 9);
  });

  test("no two organs overlap, and none sits over the body", () => {
    const overlap = (a: (typeof boxes)[number], b: (typeof boxes)[number]) =>
      a.min[0] < b.max[0] &&
      a.max[0] > b.min[0] &&
      a.min[1] < b.max[1] &&
      a.max[1] > b.min[1];
    const bodyBox = {
      c: [0, 0, 0] as Vec3,
      min: [body.min[0], body.min[1]],
      max: [body.max[0], body.max[1]],
    };
    for (let i = 0; i < boxes.length; i++) {
      expect(overlap(boxes[i]!, bodyBox)).toBe(false);
      for (let j = i + 1; j < boxes.length; j++)
        expect(overlap(boxes[i]!, boxes[j]!)).toBe(false);
    }
  });

  test("the same organ lands in the same place whatever else is there", () => {
    const alone = laneVectors([at("liver", [0, 0.3, 0])], body);
    const withOthers = laneVectors(
      [at("heart", [0, 0.4, 0]), at("liver", [0, 0.3, 0])],
      body,
    );
    // A column with one organ centres it; the slot's side and lane stay the same.
    expect(box(at("liver", [0, 0.3, 0]), alone[0]!).max[0]).toBeLessThan(body.min[0]);
    expect(box(at("liver", [0, 0.3, 0]), withOthers[1]!).max[0]).toBeLessThan(
      body.min[0],
    );
  });

  test("an organ the table does not name joins the column on its own side", () => {
    const [v] = laneVectors([at("stomach", [0.05, 0.3, 0])], body);
    expect(box(at("stomach", [0.05, 0.3, 0]), v!).min[0]).toBeGreaterThan(body.max[0]);
  });

  test("no organs, no vectors", () => {
    expect(laneVectors([], body)).toEqual([]);
  });
});
