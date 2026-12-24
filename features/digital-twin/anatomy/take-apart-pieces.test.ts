import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { Box3, type Object3D, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

import { ATLASES } from "@/packages/anatomy/manifest";

import { femaleSkeletonSupplement } from "./female-skeleton";
import { prepareAtlas } from "./prepare-atlas";
import { replaceStandaloneVasculature, vesselFitOf } from "./standalone-vasculature";
import { keepAtlasAnatomy, takeApartFit } from "./take-apart-fit";
import {
  HER_OWN_BONES,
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

describe("HER_OWN_BONES", () => {
  test("names exactly the bones her own pelvis and ribcage replace", () => {
    for (const name of [
      "left hip",
      "right hip",
      "sacrum",
      "left first rib",
      "right twelfth rib",
    ])
      expect(HER_OWN_BONES.test(name)).toBe(true);
    for (const name of ["right thigh", "sternum", "left humerus", "coccyx"])
      expect(HER_OWN_BONES.test(name)).toBe(false);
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

const piecesFor = async (female: boolean) => {
  const root = await parse(female ? "hra.ao.glb" : "hra-m.ao.glb");
  replaceStandaloneVasculature(root, await parse("bodyparts3d.ao.glb"), true);
  const fit = vesselFitOf(root);
  if (!fit) throw new Error("vessels not fitted");
  const atlas = prepareAtlas(
    root,
    ATLASES[female ? "hra-f" : "hra-m"],
    female ? femaleSkeletonSupplement(await parse("s0859.reference.glb")) : null,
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
      bones.some((p) => p.source === "bodyparts3d" && HER_OWN_BONES.test(p.name)),
    ).toBe(false);
    expect(bones.filter((p) => p.source === "hra").map((p) => p.name)).toEqual([
      "pelvis",
    ]);
    expect(
      bones.filter((p) => p.source === "s0859" && /rib$/.test(p.name)).length,
    ).toBeGreaterThanOrEqual(20);
    expect(pieces.filter((p) => p.name === "heart")).toHaveLength(1);
    expect(sourcesOf(pieces)).toEqual(["hra", "bodyparts3d", "s0859"]);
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
