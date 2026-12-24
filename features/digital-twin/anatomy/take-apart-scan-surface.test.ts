import { describe, expect, test } from "bun:test";
import {
  Bone,
  Box3,
  BoxGeometry,
  BufferAttribute,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  Texture,
  Vector3,
} from "three";

import { demoBodyApiUrl, demoBodyIdFor } from "@/packages/anatomy/demo-bodies";

import { sourcesOf, type TakeApartPiece } from "./take-apart-pieces";
import { scanSurfaceIn } from "./take-apart-scan-surface";
import { surfaceRequestFor } from "./take-apart-scene";
import { mixedBonesLine } from "./take-apart-slider";
import { scanOverlaysOn } from "./take-apart-store";

/** A synthetic scan: one box 0.5 wide, 1.7 tall and 0.3 deep, standing 0.2 above the floor. */
const syntheticScan = (map: Texture | null = null) => {
  const root = new Group();
  const geometry = new BoxGeometry(0.5, 1.7, 0.3);
  geometry.translate(0, 0.85 + 0.2, 0);
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ map }));
  root.add(mesh);
  return { root, mesh, geometry };
};

const boxOf = (geometry: Mesh["geometry"]) => {
  geometry.computeBoundingBox();
  return geometry.boundingBox ?? new Box3();
};

describe("the scan's own surface while apart (#935)", () => {
  test("keeps the scan's true size and shape, feet on the atlas's floor line", () => {
    const { root } = syntheticScan();
    const atlasRoot = new Object3D();
    const surface = scanSurfaceIn(root, atlasRoot, -0.9);
    expect(surface).not.toBeNull();
    const box = boxOf(surface!.geometry);
    expect(box.max.y - box.min.y).toBeCloseTo(1.7, 5);
    expect(box.max.x - box.min.x).toBeCloseTo(0.5, 5);
    expect(box.max.z - box.min.z).toBeCloseTo(0.3, 5);
    expect(box.min.y).toBeCloseTo(-0.9, 5);
  });

  test("is copied into the atlas root's frame, not squeezed to its box", () => {
    const { root } = syntheticScan();
    const parent = new Group();
    const atlasRoot = new Object3D();
    atlasRoot.scale.setScalar(2);
    atlasRoot.position.set(1, 0, 0);
    parent.add(atlasRoot);
    const surface = scanSurfaceIn(root, atlasRoot, 0)!;
    const box = boxOf(surface.geometry);
    // Shown through the root's matrix (twice the size), it stands 1.7 tall again.
    expect((box.max.y - box.min.y) * 2).toBeCloseTo(1.7, 5);
    expect(((box.min.x + box.max.x) / 2) * 2 + 1).toBeCloseTo(0, 5);
  });

  test("reads the scan without changing or disposing it", () => {
    const { root, mesh, geometry } = syntheticScan();
    const before = Float32Array.from(geometry.getAttribute("position").array);
    const material = mesh.material;
    let disposed = false;
    geometry.addEventListener("dispose", () => {
      disposed = true;
    });
    const surface = scanSurfaceIn(root, new Object3D(), -1)!;
    expect(surface.geometry).not.toBe(geometry);
    expect(Float32Array.from(geometry.getAttribute("position").array)).toEqual(before);
    expect(mesh.geometry).toBe(geometry);
    expect(mesh.material).toBe(material);
    surface.geometry.dispose();
    expect(disposed).toBe(false);
  });

  test("keeps the scan's own texture, shared rather than copied", () => {
    const map = new Texture();
    const surface = scanSurfaceIn(syntheticScan(map).root, new Object3D(), 0)!;
    expect(surface.map).toBe(map);
    expect(surface.geometry.getAttribute("uv")).toBeDefined();
  });

  test("uses vertex colours when there is no texture, else the plain surface", () => {
    const { root, geometry } = syntheticScan();
    const plain = scanSurfaceIn(root, new Object3D(), 0)!;
    expect(plain.map).toBeNull();
    expect(plain.vertexColors).toBe(false);
    const count = geometry.getAttribute("position").count;
    geometry.setAttribute(
      "color",
      new BufferAttribute(new Float32Array(count * 3).fill(0.5), 3),
    );
    const coloured = scanSurfaceIn(root, new Object3D(), 0)!;
    expect(coloured.vertexColors).toBe(true);
    expect(coloured.geometry.getAttribute("color")).toBeDefined();
  });

  test("two different textures fall back to the plain surface", () => {
    const { root } = syntheticScan(new Texture());
    const second = new Mesh(
      new BoxGeometry(0.1, 0.1, 0.1),
      new MeshStandardMaterial({ map: new Texture() }),
    );
    root.add(second);
    expect(scanSurfaceIn(root, new Object3D(), 0)!.map).toBeNull();
  });

  test("leaves out hidden parts of the scan, but reads it while the slider hides its root", () => {
    const { root } = syntheticScan();
    const overlay = new Mesh(new BoxGeometry(5, 5, 5));
    overlay.visible = false;
    root.add(overlay);
    root.visible = false;
    const box = boxOf(scanSurfaceIn(root, new Object3D(), 0)!.geometry);
    expect(box.max.x - box.min.x).toBeCloseTo(0.5, 5);
  });

  test("stands upright through the real quarter turn between a Z-up scan and the Y-up atlas", () => {
    // The scan stands along z; the atlas root is turned a quarter about x into the scan's world.
    const root = new Group();
    const geometry = new BoxGeometry(0.5, 0.3, 1.7);
    geometry.translate(0, 0, 0.85);
    root.add(new Mesh(geometry, new MeshStandardMaterial()));
    const world = new Group();
    world.rotation.x = Math.PI / 2;
    const atlasRoot = new Object3D();
    world.add(atlasRoot);
    const box = boxOf(scanSurfaceIn(root, atlasRoot, 0)!.geometry);
    expect(box.max.y - box.min.y).toBeCloseTo(1.7, 5);
    expect(box.max.z - box.min.z).toBeCloseTo(0.3, 5);
    expect(box.min.y).toBeCloseTo(0, 5);
  });

  test("a mirrored scan keeps its faces turned outwards", () => {
    const { root, mesh } = syntheticScan();
    mesh.scale.x = -1;
    const surface = scanSurfaceIn(root, new Object3D(), 0)!;
    const position = surface.geometry.getAttribute("position");
    const index = surface.geometry.index!;
    const centre = boxOf(surface.geometry).getCenter(new Vector3());
    const [a, b, c] = [0, 1, 2].map((k) =>
      new Vector3().fromBufferAttribute(position, index.getX(k)),
    );
    const face = new Vector3().subVectors(b!, a!).cross(new Vector3().subVectors(c!, a!));
    const out = a!.clone().add(b!).add(c!).divideScalar(3).sub(centre);
    expect(face.dot(out)).toBeGreaterThan(0);
  });

  test("a skinned scan is copied as its bones pose it", () => {
    const geometry = new BoxGeometry(0.5, 1, 0.3);
    geometry.translate(0, 0.5, 0);
    const count = geometry.getAttribute("position").count;
    geometry.setAttribute(
      "skinIndex",
      new BufferAttribute(new Uint16Array(count * 4), 4),
    );
    geometry.setAttribute(
      "skinWeight",
      new BufferAttribute(
        new Float32Array(count * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)),
        4,
      ),
    );
    const bone = new Bone();
    const mesh = new SkinnedMesh(geometry, new MeshStandardMaterial());
    mesh.add(bone);
    mesh.bind(new Skeleton([bone]));
    bone.scale.set(1, 2, 1);
    const root = new Group();
    root.add(mesh);
    const box = boxOf(scanSurfaceIn(root, new Object3D(), 0)!.geometry);
    expect(box.max.y - box.min.y).toBeCloseTo(2, 5);
  });

  test("several meshes are joined into one surface", () => {
    const { root, geometry } = syntheticScan();
    const second = new BoxGeometry(0.2, 0.2, 0.2);
    second.translate(1, 1, 0);
    root.add(new Mesh(second, new MeshStandardMaterial()));
    const surface = scanSurfaceIn(root, new Object3D(), 0)!;
    expect(surface.geometry.getAttribute("position").count).toBe(
      geometry.getAttribute("position").count + second.getAttribute("position").count,
    );
    expect(surface.geometry.index!.count).toBe(
      geometry.index!.count + second.index!.count,
    );
  });

  test("reuses the scan's own normals, turned with it", () => {
    const { root, mesh, geometry } = syntheticScan();
    mesh.rotation.y = Math.PI;
    const surface = scanSurfaceIn(root, new Object3D(), 0)!;
    const before = new Vector3().fromBufferAttribute(geometry.getAttribute("normal"), 0);
    const after = new Vector3().fromBufferAttribute(
      surface.geometry.getAttribute("normal"),
      0,
    );
    expect(after.x).toBeCloseTo(-before.x, 5);
    expect(after.z).toBeCloseTo(-before.z, 5);
  });

  test("keeps a two-sided scan two-sided", () => {
    const { root, mesh } = syntheticScan();
    expect(scanSurfaceIn(root, new Object3D(), 0)!.side).toBe(FrontSide);
    (mesh.material as MeshStandardMaterial).side = DoubleSide;
    expect(scanSurfaceIn(root, new Object3D(), 0)!.side).toBe(DoubleSide);
  });

  test("copies a half-million-triangle scan in reasonable time", () => {
    const root = new Group();
    const sphere = new SphereGeometry(0.5, 708, 354);
    root.add(new Mesh(sphere, new MeshStandardMaterial()));
    const start = performance.now();
    const surface = scanSurfaceIn(root, new Object3D(), 0)!;
    const ms = performance.now() - start;
    expect(surface.geometry.index!.count / 3).toBeGreaterThan(495_000);
    expect(ms).toBeLessThan(5000);
  });

  test("a scan without a mesh gives no surface", () => {
    expect(scanSurfaceIn(new Group(), new Object3D(), 0)).toBeNull();
  });
});

describe("which body the Body figure comes from", () => {
  test("a scan never asks for the demo body", () => {
    expect(surfaceRequestFor("scan", false)).toBeNull();
    expect(surfaceRequestFor("scan", true)).toBeNull();
  });

  test("a scan's surface is credited as the scan, never as the demo body", () => {
    const piece = (source: TakeApartPiece["source"]) => ({ source }) as TakeApartPiece;
    expect(sourcesOf([piece("hra"), piece("scan")])).toEqual(["hra", "scan"]);
    expect(sourcesOf([piece("hra"), piece("scan")])).not.toContain("anny");
  });

  test("the demo body is loaded as before", () => {
    expect(surfaceRequestFor("demo", false)).toBe(demoBodyApiUrl(demoBodyIdFor("male")));
    expect(surfaceRequestFor("demo", true)).toBe(demoBodyApiUrl(demoBodyIdFor("female")));
  });
});

describe("whose bones, on the female atlas", () => {
  test("the female demo body is 'her'; a scan, whose sex is not known, is not", () => {
    expect(mixedBonesLine(true, true, false)).toMatch(/^Her pelvis/);
    expect(mixedBonesLine(true, true, true)).toMatch(/^The pelvis and organs/);
    expect(mixedBonesLine(true, false, true)).toMatch(/other bones are BodyParts3D's/);
    expect(mixedBonesLine(true, true, true)).not.toMatch(/\bher\b/i);
    expect(mixedBonesLine(false, false, true)).toBeNull();
  });
});

describe("the scan's markers while apart", () => {
  test("hide while apart and come back at 0", () => {
    expect(scanOverlaysOn("scan", false)).toBe(true);
    expect(scanOverlaysOn("scan", true)).toBe(false);
    expect(scanOverlaysOn("scan", false)).toBe(true);
  });

  test("never show on the demo body", () => {
    expect(scanOverlaysOn("demo", false)).toBe(false);
  });
});
