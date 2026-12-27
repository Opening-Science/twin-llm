import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { Box3, Mesh, type Object3D, Vector3 } from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { ATLASES } from "@/packages/anatomy/manifest";
import { S0859_IN_HRA_FEMALE, S0859_PIN } from "@/packages/anatomy/skeletons";

const DIR = "data/anatomy";
const BUILD = `${DIR}/${S0859_PIN.fileName}`;
const ATLAS = `${DIR}/${ATLASES["hra-f"].fileName}`;
const installed = existsSync(BUILD) && existsSync(ATLAS);

const parse = async (path: string): Promise<Object3D> => {
  const bytes = new Uint8Array(await readFile(path));
  const loader = new GLTFLoader();
  await MeshoptDecoder.ready;
  loader.setMeshoptDecoder(MeshoptDecoder);
  return (await loader.parseAsync(bytes.buffer, "")).scene;
};

/** Bounding-box centres of a mesh's loose pieces (its vertebrae), from the top down. */
const pieceCentres = (mesh: Mesh): Vector3[] => {
  const position = mesh.geometry.getAttribute("position");
  const index = mesh.geometry.index!;
  const parent = Array.from({ length: position.count }, (_, i) => i);
  const find = (i: number): number => {
    let at = i;
    while (parent[at] !== at) {
      parent[at] = parent[parent[at]!]!;
      at = parent[at]!;
    }
    return at;
  };
  for (let i = 0; i < index.count; i += 3) {
    const first = find(index.getX(i));
    parent[find(index.getX(i + 1))] = first;
    parent[find(index.getX(i + 2))] = first;
  }
  const pieces = new Map<number, { box: Box3; count: number }>();
  for (let i = 0; i < position.count; i += 1) {
    const root = find(i);
    const piece = pieces.get(root) ?? { box: new Box3(), count: 0 };
    piece.box.expandByPoint(
      new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld),
    );
    piece.count += 1;
    pieces.set(root, piece);
  }
  // Smaller pieces are slivers, not vertebrae (`fit_skeleton.py`).
  return [...pieces.values()]
    .filter((piece) => piece.count >= 500)
    .map((piece) => piece.box.getCenter(new Vector3()))
    .sort((a, b) => b.y - a.y);
};

describe.skipIf(!installed)("the ribcage's placement, from the real files", () => {
  test("the numbers in skeletons.ts are the landmark fit of these two files", async () => {
    const [build, atlas] = await Promise.all([parse(BUILD), parse(ATLAS)]);
    build.updateMatrixWorld(true);
    atlas.updateMatrixWorld(true);
    const ours = new Map<string, Vector3>();
    build.traverse((object) => {
      const name: unknown = object.userData.name;
      if (typeof name === "string") {
        ours.set(name, new Box3().setFromObject(object, true).getCenter(new Vector3()));
      }
    });
    const sternum = new Box3();
    let spine: Vector3[] = [];
    atlas.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const of = `${object.userData.anatomical_structure_of} ${object.parent?.userData.anatomical_structure_of}`;
      if (/VHFVertebrae/.test(of)) spine = pieceCentres(object);
      if (/VHF(Sternum|Manubrium)/.test(of)) sternum.expandByObject(object, true);
    });
    const words =
      "second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth";
    const from = words
      .split(" ")
      .map((word) => ours.get(`${word} thoracic vertebra`)!)
      .concat(ours.get("sternum")!);
    // From the top: C1 to C7 and T1 are the first eight pieces; then T2 to T12.
    const to = spine.slice(8, 19).concat(sternum.getCenter(new Vector3()));
    expect(to).toHaveLength(from.length);
    const mean = (points: readonly Vector3[]) =>
      points
        .reduce((sum, point) => sum.add(point), new Vector3())
        .divideScalar(points.length);
    const [a, b] = [mean(from), mean(to)];
    let along = 0;
    let own = 0;
    from.forEach((point, i) => {
      const centred = point.clone().sub(a);
      along += centred.dot(to[i]!.clone().sub(b));
      own += centred.lengthSq();
    });
    const scale = along / own;
    const shift = b.clone().addScaledVector(a, -scale);
    expect(scale).toBeCloseTo(S0859_IN_HRA_FEMALE.scale, 6);
    shift
      .toArray()
      .forEach((value, axis) =>
        expect(value).toBeCloseTo(S0859_IN_HRA_FEMALE.shift[axis]!, 6),
      );
    expect(mean(to.slice(0, 11)).x).toBeCloseTo(S0859_IN_HRA_FEMALE.midlineX, 6);
  });
});
