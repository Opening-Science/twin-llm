import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  Bone,
  Box3,
  BoxGeometry,
  Group,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  Vector3,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

import { fitAtlasToScan, type ScanFrame } from "@/packages/anatomy/fit";
import { ATLASES, type AtlasId } from "@/packages/anatomy/manifest";

import { prepareDemoBody } from "../demo-body";
import { prepareAtlas } from "./prepare-atlas";
import { hipJointsFor, readScanFrame } from "./scan-frame";

/** A 1.9 m box body in the atlas frame (+Y up), with two hip joints at 0.95 m named as given. */
const rigged = (left: string, right: string): Object3D => {
  const root = new Group();
  const geometry = new BoxGeometry(0.6, 1.9, 0.3);
  geometry.translate(0, 0.95, 0);
  root.add(new Mesh(geometry));
  for (const [name, x] of [
    [left, 0.09],
    [right, -0.09],
  ] as const) {
    const bone = new Bone();
    bone.name = name;
    bone.position.set(x, 0.95, 0.02);
    root.add(bone);
  }
  return root;
};

describe("readScanFrame hip joints", () => {
  test("finds a BodyLoop scan's hips", () => {
    const frame = readScanFrame(
      prepareDemoBody(rigged("mixamorig:LeftUpLeg", "mixamorig:RightUpLeg")),
    );
    expect(frame.hipMidpoint).not.toBeNull();
  });

  test("BodyParts3D keeps the box centre on a rigged ANNY demo body", () => {
    const anny = prepareDemoBody(rigged("upperleg01L", "upperleg01R"));
    expect(readScanFrame(anny).hipMidpoint).toBeNull();
    expect(readScanFrame(anny, null, hipJointsFor("bodyparts3d")).hipMidpoint).toBeNull();
  });

  test("finds the rigged ANNY demo body's hips for HRA, so it is anchored there, not at the box centre", () => {
    const frame = readScanFrame(
      prepareDemoBody(rigged("upperleg01L", "upperleg01R")),
      null,
      hipJointsFor("hra"),
    );
    expect(frame.hipMidpoint).not.toBeNull();
    // atlas frame (x, y, z) → scan frame (x, -z, y)
    expect(frame.hipMidpoint!.x).toBeCloseTo(0, 6);
    expect(frame.hipMidpoint!.y).toBeCloseTo(-0.02, 6);
    expect(frame.hipMidpoint!.z).toBeCloseTo(0.95, 6);
    const fit = fitAtlasToScan(
      {
        box: new Box3(new Vector3(-0.3, 0, -0.1), new Vector3(0.3, 1.8, 0.1)),
        hipAnchor: { x: 0, z: 0.03 },
        mirrorX: false,
      },
      frame,
    );
    expect(fit.anchor).toBe("hips");
  });
});

// With the real files installed (`bun run anatomy:fetch`): where HRA's organs land in the demo bodies.
const DIR = join(import.meta.dir, "../../../data/anatomy");
const BODIES = [
  { atlas: "hra-m", body: "anny-adult-m.rigged.glb" },
  { atlas: "hra-f", body: "anny-adult-f.rigged.glb" },
] as const satisfies readonly { atlas: AtlasId; body: string }[];

const parse = async (file: string): Promise<Object3D> => {
  const bytes = readFileSync(join(DIR, file));
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  await MeshoptDecoder.ready;
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  return (await loader.parseAsync(buffer, "")).scene;
};

/** The box of the body's surface points that pass `keep`, in the scan frame (+Z up, faces −Y). */
const surface = (root: Object3D, keep: (v: Vector3) => boolean): Box3 => {
  const box = new Box3();
  const v = new Vector3();
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const position = node.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
      if (keep(v)) box.expandByPoint(v);
    }
  });
  return box;
};

type Placement = Readonly<{
  brain: Box3;
  skull: Box3;
  organs: Readonly<
    Record<"heart" | "liver", { at: number; front: number; back: number }>
  >;
}>;

/** Fits the atlas into the body by `frame` and measures the brain in the skull and the heart and liver in the trunk (depth, scan y). */
const place = async (
  atlasId: AtlasId,
  body: Object3D,
  frame: ScanFrame,
): Promise<Placement> => {
  const root = await parse(ATLASES[atlasId].fileName);
  const prepared = prepareAtlas(root, ATLASES[atlasId]);
  const fit = fitAtlasToScan(
    { box: prepared.box, hipAnchor: ATLASES[atlasId].hipAnchor, mirrorX: false },
    frame,
  );
  const holder = new Group();
  holder.applyMatrix4(fit.matrix);
  holder.add(root);
  holder.updateMatrixWorld(true);
  const of = (groups: readonly string[]) => {
    const box = new Box3();
    for (const part of prepared.parts)
      if (groups.includes(part.group ?? ""))
        box.union(new Box3().setFromObject(part.mesh));
    return box;
  };
  const slab = (c: Vector3) =>
    surface(body, (v) => Math.abs(v.z - c.z) < 0.02 && Math.abs(v.x - c.x) < 0.07);
  const brain = of(["brain", "allenbrain"]);
  const organ = (group: string) => {
    const c = of([group]).getCenter(new Vector3());
    const trunk = slab(c);
    return { at: c.y, front: trunk.min.y, back: trunk.max.y };
  };
  return {
    brain,
    skull: slab(brain.getCenter(new Vector3())),
    organs: { heart: organ("heart"), liver: organ("liver") },
  };
};

describe("the rigged demo bodies' shading", () => {
  for (const { body: file } of BODIES) {
    test.skipIf(!existsSync(join(DIR, file)))(
      `${file}: loaded flat shaded, prepared smooth with normals`,
      async () => {
        const meshes = (root: Object3D): Mesh[] => {
          const found: Mesh[] = [];
          root.traverse((object) => {
            if (object instanceof Mesh) found.push(object);
          });
          return found;
        };
        const flat = (root: Object3D) =>
          meshes(root).map(
            ({ material }) => (material as MeshStandardMaterial).flatShading,
          );
        const scene = await parse(file);
        expect(flat(scene)).toEqual([true]);
        const body = prepareDemoBody(scene);
        expect(flat(body)).toEqual([false]);
        expect(meshes(body)[0]?.geometry.getAttribute("normal")).toBeDefined();
      },
      120_000,
    );
  }
});

describe("HRA's organs in the rigged demo bodies", () => {
  for (const { atlas, body: file } of BODIES) {
    const installed =
      existsSync(join(DIR, ATLASES[atlas].fileName)) && existsSync(join(DIR, file));
    test.skipIf(!installed)(
      `${atlas} in ${file}: anchored at the hips; heart and liver in the trunk`,
      async () => {
        const body = prepareDemoBody(await parse(file));
        const frame = readScanFrame(body, null, hipJointsFor("hra"));
        expect(frame.hipMidpoint).not.toBeNull();
        const at = await place(atlas, body, frame);
        for (const { at: y, front, back } of Object.values(at.organs)) {
          // Inside the trunk, in its front two thirds (the heart and liver lie forward of the spine).
          expect(y).toBeGreaterThan(front);
          expect((y - front) / (back - front)).toBeLessThan(0.67);
        }
        if (atlas === "hra-m") {
          // The brain sits inside the skull with room in front and behind (it was 4 cm forward).
          expect(at.brain.min.y - at.skull.min.y).toBeGreaterThan(0.01);
          expect(at.skull.max.y - at.brain.max.y).toBeGreaterThan(0.01);
        } else {
          // HRA female's head leans back against ANNY's (docs/anatomy.md, Known limits): no rigid
          // fit puts it inside without pushing the legs out. The hip anchor must not make it worse.
          const box = await place(atlas, body, { ...frame, hipMidpoint: null });
          expect(at.brain.max.y - at.skull.max.y).toBeLessThan(
            box.brain.max.y - box.skull.max.y + 0.005,
          );
        }
      },
      120_000,
    );
  }
});
