import { describe, expect, test } from "bun:test";
import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  PerspectiveCamera,
  Vector3,
} from "three";

import { fitCameraToBox } from "../scan-scene";

import {
  attachedAnchor,
  inFirstView,
  NARROWEST,
  ORGAN_CAMERA_FOV,
  organAnchor,
  organAnchors,
} from "./organ-anchors";

type Triple = readonly [number, number, number];

const meshOf = (points: readonly Triple[], at: Triple = [0, 0, 0]): Mesh => {
  const mesh = new Mesh(
    new BufferGeometry().setAttribute(
      "position",
      new Float32BufferAttribute(points.flat(), 3),
    ),
  );
  mesh.position.set(...at);
  mesh.updateMatrixWorld(true);
  return mesh;
};

const close = (found: { x: number; y: number; z: number } | null, to: Triple) => {
  expect(found).not.toBeNull();
  expect(found!.x).toBeCloseTo(to[0], 5);
  expect(found!.y).toBeCloseTo(to[1], 5);
  expect(found!.z).toBeCloseTo(to[2], 5);
};

/** A small piece: three corners and one point near its middle. */
const piece = (x: number): Mesh =>
  meshOf([
    [x, 0, 0],
    [x + 0.4, 0, 0],
    [x, 0.2, 0],
    [x + 0.21, 0.1, 0],
  ]);

describe("the dot on a part of an organ", () => {
  test("sits on the piece nearest the middle of all its pieces", () => {
    // Middles at about 0.2, 1.2 and 5.2: their mean is nearest the second piece.
    close(attachedAnchor([piece(0), piece(1), piece(5)]), [1.21, 0.1, 0]);
  });

  test("is a point of the mesh, not the middle of its box", () => {
    // A bent tube: the middle of its box, (1, 0, 1), lies in thin air.
    const bent: readonly Triple[] = [
      [0, 0, 2],
      [0, 0, 0],
      [2, 0, 0],
    ];
    const found = attachedAnchor([meshOf(bent)])!;
    expect(
      bent.some(([x, y, z]) => found.x === x && found.y === y && found.z === z),
    ).toBe(true);
  });

  test("is where the part is drawn, not where its file put it", () => {
    const moved = meshOf(
      [
        [0, 0, 0],
        [0.4, 0, 0],
        [0, 0.2, 0],
        [0.21, 0.1, 0],
      ],
      [10, 0, 3],
    );
    close(attachedAnchor([moved]), [10.21, 0.1, 3]);
  });

  test("is nowhere for a part with nothing drawn", () => {
    expect(attachedAnchor([])).toBeNull();
    expect(attachedAnchor([new Mesh(new BufferGeometry())])).toBeNull();
    expect(organAnchor([])).toBeNull();
  });
});

describe("the dot on the organ itself", () => {
  test("sits on its left flank at its own height, not on a tip", () => {
    const organ = meshOf([
      [-1, 0, 0.9], // furthest out, but at the top
      [-0.95, 0, 0.02], // on the flank
      [0, 0, 0],
      [1, 0, -1],
      [1, 0, 1],
    ]);
    close(organAnchor([organ]), [-0.95, 0, 0.02]);
  });

  test("looks at every piece of an organ of several", () => {
    const right = meshOf([
      [2, 0, -1],
      [3, 0, 0],
      [2.5, 0, 1],
    ]);
    const left = meshOf([
      [-3, 0, 0.1],
      [-2, 0, 1],
      [-2, 0, -1],
    ]);
    close(organAnchor([right, left]), [-3, 0, 0.1]);
  });
});

describe("the dots of a whole picture", () => {
  test("give the organ one dot under its own group and each attached group one", () => {
    const anchors = organAnchors("kidney", [
      {
        mesh: meshOf([
          [-1, 0, 0],
          [1, 0, 1],
          [1, 0, -1],
        ]),
        group: "kidney",
        where: "main",
      },
      { mesh: piece(0), group: "minorcalyx", where: "attached" },
      { mesh: piece(0.5), group: "minorcalyx", where: "attached" },
      { mesh: piece(2.5), group: "minorcalyx", where: "attached" },
      { mesh: piece(9), group: "ureter", where: "attached" },
    ]);
    expect(anchors.map((anchor) => anchor.id)).toEqual([
      "kidney",
      "minorcalyx",
      "ureter",
    ]);
    const [x, y, z] = anchors[0]!.position;
    close({ x, y, z }, [-1, 0, 0]);
    expect(anchors[1]!.position[0]).toBeCloseTo(0.71, 5);
    // The ureter's own middle is far from the organ, so its dot is its point nearest it.
    expect(anchors[2]!.position[0]).toBeCloseTo(9, 5);
  });

  test("keep a part's own dot where its middle lies near the organ", () => {
    const anchors = organAnchors("kidney", [
      {
        mesh: meshOf([
          [-1, 0, 0],
          [1, 0, 1],
          [1, 0, -1],
        ]),
        group: "kidney",
        where: "main",
      },
      // Its middle is just outside the organ, where the picture still shows it.
      { mesh: piece(0.8), group: "renalpelvis", where: "attached" },
    ]);
    expect(anchors[1]!.position[0]).toBeCloseTo(1.01, 5);
  });

  test("move a dot the first view would cut off, however near the organ it lies", () => {
    const anchors = organAnchors("kidney", [
      {
        mesh: meshOf([
          [-1, 0, 0],
          [1, 0, 1],
          [1, 0, -1],
        ]),
        group: "kidney",
        where: "main",
      },
      // From inside the organ to well below it: its own dot (−1.4) is under the picture's edge.
      {
        mesh: meshOf([
          [0, 0, -0.8],
          [0, 0, -1.4],
          [0, 0, -2],
        ]),
        group: "ureter",
        where: "attached",
      },
    ]);
    expect(anchors[1]!.position[2]).toBeCloseTo(-0.8, 5);
  });

  test("leave out a group with nothing to point at", () => {
    const anchors = organAnchors("brain", [
      { mesh: new Mesh(new BufferGeometry()), group: "allenbrain", where: "main" },
      { mesh: piece(0), group: "brain", where: "attached" },
    ]);
    expect(anchors.map((anchor) => anchor.id)).toEqual(["brain"]);
  });
});

describe("the first view", () => {
  test("is what the page's camera shows once it has framed the organ", () => {
    const organ = new Box3(new Vector3(-0.3, -0.2, -0.5), new Vector3(0.3, 0.2, 0.5));
    const camera = new PerspectiveCamera(ORGAN_CAMERA_FOV, 1, 0.01, 40);
    fitCameraToBox(camera, organ);
    camera.updateMatrixWorld(true);
    for (const x of [-0.7, -0.5, 0, 0.5, 0.7]) {
      for (const y of [-0.4, 0, 0.4]) {
        for (const z of [-0.8, -0.65, -0.45, 0, 0.45, 0.65, 0.8]) {
          const point = new Vector3(x, y, z);
          const seen = point.clone().project(camera);
          const shown = Math.max(Math.abs(seen.x), Math.abs(seen.y)) <= 1;
          // Never says a point is shown that the camera cuts off.
          if (inFirstView(point, organ)) expect(shown).toBe(true);
        }
      }
    }
    expect(inFirstView(new Vector3(0, 0, -0.5), organ)).toBe(true);
    expect(inFirstView(new Vector3(0, 0, -0.65), organ)).toBe(false);
  });

  test("holds on a phone's picture, in front of the organ and behind it", () => {
    const organ = new Box3(new Vector3(-0.5, -0.2, -0.3), new Vector3(0.5, 0.2, 0.3));
    for (const aspect of [0.4, 0.45, 0.5, 0.55, 0.65, 0.75, 0.85, 0.95]) {
      const camera = new PerspectiveCamera(ORGAN_CAMERA_FOV, aspect, 0.01, 40);
      const middle = fitCameraToBox(camera, organ);
      // As `FitOrganCamera` steps back: by the shape in tenths, rounded down.
      const narrow = Math.max(NARROWEST, Math.floor(aspect * 10) / 10);
      camera.position.sub(middle).divideScalar(narrow).add(middle);
      camera.updateMatrixWorld(true);
      for (let x = -1; x <= 1; x += 0.01) {
        for (const y of [-0.6, 0, 0.6]) {
          const point = new Vector3(x, y, 0);
          if (!inFirstView(point, organ)) continue;
          expect(Math.abs(point.clone().project(camera).x)).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});
