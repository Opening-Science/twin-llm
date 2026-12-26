import { expect, test } from "bun:test";
import { BoxGeometry, Group, Matrix4, Mesh, Vector3 } from "three";

import { atlasOriginOrgans, movedShapes } from "./origin-organs";

const firstPoint = (geometry: { getAttribute: (name: "position") => unknown }) =>
  new Vector3().fromBufferAttribute(
    geometry.getAttribute("position") as Parameters<Vector3["fromBufferAttribute"]>[0],
    0,
  );

test("the glow takes the liver of the atlas on screen, in the particles' frame", () => {
  const root = new Group();
  root.position.set(5, 0, 0); // the root's own place cancels out
  const liver = new Mesh(new BoxGeometry(1, 1, 1));
  liver.position.set(0, 1, 0);
  const skin = new Mesh(new BoxGeometry(1, 1, 1));
  root.add(liver, skin);
  const rootToParticles = new Matrix4().makeTranslation(0, 0, 2);
  const organs = atlasOriginOrgans(
    root,
    [
      { mesh: liver, group: "liver" },
      { mesh: skin, group: "skin" },
      { mesh: skin, group: null },
    ],
    rootToParticles,
  );
  const shapes = organs!.shapes("liver");
  expect(shapes).toHaveLength(1);
  // Baked once, when first asked for; other organs have none here.
  expect(organs!.shapes("liver")).toBe(shapes);
  expect(organs!.shapes("heart")).toEqual([]);
  const corner = firstPoint(liver.geometry);
  const baked = firstPoint(shapes[0]!);
  expect(baked.toArray()).toEqual([corner.x, corner.y + 1, corner.z + 2]);
  organs!.dispose();
});

test("an atlas without organ groups (BodyParts3D) has none, so HRA male's are loaded", () => {
  const root = new Group();
  const part = new Mesh(new BoxGeometry(1, 1, 1));
  root.add(part);
  expect(
    atlasOriginOrgans(root, [{ mesh: part, group: null }], new Matrix4()),
  ).toBeNull();
});

test("bent copies follow the vessel warp and leave the shared shapes alone", () => {
  const shape = new BoxGeometry(1, 1, 1);
  const before = firstPoint(shape);
  const moved = movedShapes([shape], (point) => void point.setX(point.x + 1));
  expect(firstPoint(moved[0]!).x).toBeCloseTo(before.x + 1);
  expect(firstPoint(shape).x).toBe(before.x);
});

test("an organ moving when first asked for (the body coming back together) bakes at rest", () => {
  const root = new Group();
  const liver = new Mesh(new BoxGeometry(1, 1, 1));
  liver.position.set(0, 1, 0);
  root.add(liver);
  const organs = atlasOriginOrgans(
    root,
    [{ mesh: liver, group: "liver" }],
    new Matrix4(),
  );
  liver.position.set(0.4, 1.3, 0.2);
  liver.updateMatrixWorld(true);
  const corner = firstPoint(liver.geometry);
  expect(firstPoint(organs!.shapes("liver")[0]!).toArray()).toEqual([
    corner.x,
    corner.y + 1,
    corner.z,
  ]);
  organs!.dispose();
});
