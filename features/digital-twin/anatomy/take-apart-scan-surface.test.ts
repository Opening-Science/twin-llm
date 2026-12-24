import { describe, expect, test } from "bun:test";
import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Texture,
} from "three";

import { demoBodyApiUrl, demoBodyIdFor } from "@/packages/anatomy/demo-bodies";

import { sourcesOf, type TakeApartPiece } from "./take-apart-pieces";
import { scanSurfaceIn } from "./take-apart-scan-surface";
import { surfaceRequestFor } from "./take-apart-scene";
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
