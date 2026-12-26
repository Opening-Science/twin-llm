import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { Box3, Mesh, type Object3D, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

import { ATLASES } from "@/packages/anatomy/manifest";
import { S0859_IN_HRA_FEMALE } from "@/packages/anatomy/skeletons";

import { femaleSkeletonSupplement } from "./female-skeleton";
import { prepareAtlas } from "./prepare-atlas";
import { replaceStandaloneVasculature, vesselFitOf } from "./standalone-vasculature";
import { keepAtlasAnatomy, takeApartFit } from "./take-apart-fit";
import {
  HER_OWN_PELVIS,
  HER_OWN_RIBCAGE,
  organName,
  sourcesOf,
  type TakeApartPiece,
  takeApartPieces,
} from "./take-apart-pieces";

describe("organName", () => {
  test("reads HRA's node names as plain words", () => {
    expect(organName("#VHFLeftKidneyV11")).toBe("left kidney");
    expect(organName("#VHMHeart")).toBe("heart");
    expect(organName("#VHFLungV12")).toBe("lung");
    expect(organName("VH_F_renal_pelvis_R")).toBe("renal pelvis r");
  });
});

describe("the bones her own pelvis and ribcage stand for", () => {
  test("pelvis: the hip bones and the sacrum only", () => {
    for (const name of ["left hip", "right hip", "sacrum"])
      expect(HER_OWN_PELVIS.test(name)).toBe(true);
    for (const name of ["right thigh", "left first rib", "coccyx"])
      expect(HER_OWN_PELVIS.test(name)).toBe(false);
  });
  test("ribcage: the ribs, the sternum and the costal cartilages only", () => {
    for (const name of ["left first rib", "right twelfth rib", "sternum"])
      expect(HER_OWN_RIBCAGE.test(name)).toBe(true);
    for (const name of ["right thigh", "left hip", "left humerus", "thoracic vertebra"])
      expect(HER_OWN_RIBCAGE.test(name)).toBe(false);
  });
});

const DIR = "data/anatomy";
const installed = [
  "hra.ao.glb",
  "hra-m.ao.glb",
  "bodyparts3d.ao.glb",
  "s0859.reference.glb",
].every((f) => existsSync(`${DIR}/${f}`));

const parse = async (file: string): Promise<Object3D> => {
  const bytes = await readFile(`${DIR}/${file}`);
  const loader = new GLTFLoader();
  await MeshoptDecoder.ready;
  loader.setMeshoptDecoder(MeshoptDecoder);
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  return (await loader.parseAsync(buffer, "")).scene;
};

const piecesFor = async (female: boolean, ribcage = true) => {
  const root = await parse(female ? "hra.ao.glb" : "hra-m.ao.glb");
  replaceStandaloneVasculature(root, await parse("bodyparts3d.ao.glb"), true);
  const fit = vesselFitOf(root);
  if (!fit) throw new Error("vessels not fitted");
  const atlas = prepareAtlas(
    root,
    ATLASES[female ? "hra-f" : "hra-m"],
    female && ribcage
      ? femaleSkeletonSupplement(await parse("s0859.reference.glb"), false)
      : null,
  );
  return takeApartPieces({
    atlas,
    fit,
    bodyParts3d: await parse("bodyparts3d.ao.glb"),
    female,
    surface: null,
  });
};

const boxOf = (pieces: readonly TakeApartPiece[]) =>
  pieces.reduce(
    (box, p) =>
      box.union(
        new Box3(
          p.home.clone().addScaledVector(p.size, -0.5),
          p.home.clone().addScaledVector(p.size, 0.5),
        ),
      ),
    new Box3(),
  );

describe.skipIf(!installed)("the pieces, from the real files", () => {
  test("male: BodyParts3D's named bones, HRA's organs with one heart, one vessel tree", async () => {
    const pieces = await piecesFor(false);
    const bones = pieces.filter((p) => p.layer === "bones");
    expect(bones.length).toBeGreaterThan(190);
    expect(bones.every((p) => p.source === "bodyparts3d")).toBe(true);
    expect(pieces.filter((p) => p.layer === "vessels")).toHaveLength(1);
    expect(pieces.filter((p) => p.name === "heart")).toHaveLength(1);
    expect(pieces.find((p) => p.name === "heart")?.layer).toBe("organs");
    // HRA's hyoid is not a second hyoid; its "other urethra" is named the urethra.
    expect(pieces.filter((p) => p.name === "hyoid")).toHaveLength(1);
    expect(pieces.some((p) => p.name === "urethra")).toBe(true);
    // Without the body around it, it would hang below the prostate as a thread at Layers.
    expect(pieces.find((p) => p.name === "urethra")?.gridOnly).toBe(true);
    expect(sourcesOf(pieces)).toEqual(["hra", "bodyparts3d"]);

    // The fit that placed the vessels places the bones too: HRA's brain sits inside BodyParts3D's skull.
    const skull = boxOf(
      bones.filter((p) => /frontal bone|occipital bone|parietal bone/.test(p.name)),
    );
    const brain = pieces.find((p) => p.name === "allen brain");
    expect(brain).toBeDefined();
    expect(skull.containsPoint(brain?.home ?? new Vector3(9, 9, 9))).toBe(true);
  }, 120_000);

  test("female: her own pelvis and the s0859 ribcage instead of BodyParts3D's", async () => {
    const pieces = await piecesFor(true);
    const bones = pieces.filter((p) => p.layer === "bones");
    expect(
      bones.some(
        (p) =>
          p.source === "bodyparts3d" &&
          (HER_OWN_PELVIS.test(p.name) || HER_OWN_RIBCAGE.test(p.name)),
      ),
    ).toBe(false);
    const ribcage = bones.filter((p) => p.source === "s0859").map((p) => p.name);
    expect(ribcage.some((name) => /stern/.test(name))).toBe(true);
    expect(ribcage.some((name) => /cartilage/.test(name))).toBe(true);
    expect(bones.filter((p) => p.source === "hra").map((p) => p.name)).toEqual([
      "pelvis",
    ]);
    expect(
      bones.filter((p) => p.source === "s0859" && /rib$/.test(p.name)).length,
    ).toBeGreaterThanOrEqual(20);
    expect(pieces.filter((p) => p.name === "heart")).toHaveLength(1);
    expect(sourcesOf(pieces)).toEqual(["hra", "bodyparts3d", "s0859"]);
  }, 120_000);

  test("female without her ribcage loaded: BodyParts3D's ribs stay, so she is never drawn without ribs", async () => {
    const pieces = await piecesFor(true, false);
    const bones = pieces.filter((p) => p.layer === "bones");
    expect(
      bones.some((p) => p.source === "bodyparts3d" && HER_OWN_PELVIS.test(p.name)),
    ).toBe(false);
    expect(
      bones.filter((p) => p.source === "bodyparts3d" && /\brib$/.test(p.name)).length,
    ).toBeGreaterThanOrEqual(20);
    expect(bones.some((p) => p.source === "s0859")).toBe(false);
    // HRA female's own sternum stays, as hers.
    expect(bones.some((p) => p.source === "hra" && p.name === "sternum")).toBe(true);
    expect(sourcesOf(pieces)).toEqual(["hra", "bodyparts3d"]);
  }, 120_000);

  test("male with HRA's own vessels: the bones are fitted from the landmarks kept at load", async () => {
    const root = await parse("hra-m.ao.glb");
    keepAtlasAnatomy(root);
    const atlas = prepareAtlas(root, ATLASES["hra-m"]);
    const bodyParts3d = await parse("bodyparts3d.ao.glb");
    const fit = takeApartFit(root, bodyParts3d);
    expect(fit).not.toBeNull();
    if (!fit) return;
    const pieces = takeApartPieces({
      atlas,
      fit,
      bodyParts3d,
      female: false,
      surface: null,
    });
    // The vessel tree is BodyParts3D's, head to feet, whichever vessels the atlas shows.
    const vessels = pieces.find((p) => p.layer === "vessels");
    expect(vessels?.source).toBe("bodyparts3d");
    expect(vessels?.size.y ?? 0).toBeGreaterThan(1.5);
    expect(
      pieces.some((p) => /plexus|sciatic|femoral nerve|spinal nerve/.test(p.name)),
    ).toBe(false);
    const skull = boxOf(
      pieces.filter((p) => /frontal bone|occipital bone|parietal bone/.test(p.name)),
    );
    const brain = pieces.find((p) => p.name === "allen brain");
    expect(skull.containsPoint(brain?.home ?? new Vector3(9, 9, 9))).toBe(true);
  }, 120_000);
});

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
    const [build, atlas] = await Promise.all([
      parse("s0859.reference.glb"),
      parse("hra.ao.glb"),
    ]);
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
