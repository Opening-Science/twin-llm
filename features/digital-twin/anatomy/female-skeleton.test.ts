import { describe, expect, test } from "bun:test";
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
} from "three";

import { partsFor } from "@/packages/anatomy/highlight";
import { ATLASES } from "@/packages/anatomy/manifest";
import { skeletonApiUrl } from "@/packages/anatomy/skeletons";

import {
  femaleSkeletonSupplement,
  parseSkeletonStatus,
  skeletonUrlFor,
} from "./female-skeleton";
import { layerFadeUniforms } from "./layer-material";
import { prepareAtlas } from "./prepare-atlas";

const BOTH = { "hra-f": true, "anny-adult-f": true } as const;
const NONE = { "hra-f": false, "anny-adult-f": false } as const;

describe("skeletonUrlFor", () => {
  test("a female body on HRA female gets the copy in the atlas's frame when it is made here", () => {
    expect(
      skeletonUrlFor({
        atlasId: "hra-f",
        sex: "female",
        fittedBody: null,
        installed: BOTH,
      }),
    ).toBe(skeletonApiUrl("hra-f"));
  });

  test("with Fit atlas to body it gets the copy placed on the rigged female body", () => {
    expect(
      skeletonUrlFor({
        atlasId: "hra-f",
        sex: "female",
        fittedBody: "anny-adult-f",
        installed: BOTH,
      }),
    ).toBe(skeletonApiUrl("anny-adult-f"));
    expect(
      skeletonUrlFor({
        atlasId: "hra-f",
        sex: "female",
        fittedBody: "anny-adult-f",
        installed: { "hra-f": true, "anny-adult-f": false },
      }),
    ).toBeNull();
  });

  test("a female body without the skeleton installed loads none, as before", () => {
    for (const installed of [NONE, null]) {
      expect(
        skeletonUrlFor({ atlasId: "hra-f", sex: "female", fittedBody: null, installed }),
      ).toBeNull();
    }
  });

  test("a male body is unchanged, also on HRA female; so is a scan and every other atlas", () => {
    expect(
      skeletonUrlFor({
        atlasId: "hra-f",
        sex: "male",
        fittedBody: null,
        installed: BOTH,
      }),
    ).toBeNull();
    expect(
      skeletonUrlFor({ atlasId: "hra-f", sex: null, fittedBody: null, installed: BOTH }),
    ).toBeNull();
    for (const atlasId of ["bodyparts3d", "hra-m"] as const) {
      expect(
        skeletonUrlFor({ atlasId, sex: "female", fittedBody: null, installed: BOTH }),
      ).toBeNull();
    }
  });
});

describe("parseSkeletonStatus", () => {
  test("reads the status rows; an older status has none", () => {
    expect(
      parseSkeletonStatus({
        skeletons: [
          { id: "hra-f", installed: true },
          { id: "elsewhere", installed: true },
        ],
      }),
    ).toEqual({ "hra-f": true, "anny-adult-f": false });
    expect(parseSkeletonStatus({ atlases: [] })).toEqual(NONE);
    expect(parseSkeletonStatus(null)).toEqual(NONE);
  });
});

const triangle = (x: number): BufferGeometry => {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array([x, 0, 0, x + 0.01, 0, 0, x, 0.01, 0]), 3),
  );
  return geometry;
};

const node = (extras: Record<string, unknown>, name: string, x = 0): Mesh => {
  const mesh = new Mesh(triangle(x), new MeshStandardMaterial());
  mesh.name = name;
  mesh.userData = extras;
  return mesh;
};

const hra = (group: string, name: string, x = 0): Mesh =>
  node({ anatomical_structure_of: group, ontologyid: "-" }, name, x);

const s0859 = (label: string, system: string, name: string): Mesh =>
  node({ term: name.replace("_", ":"), name: label, system, licence: "CC-BY-4.0" }, name);

/** A tiny HRA female: skin, liver, spine, pelvis, sternum and manubrium. */
const hraFemale = (): Group => {
  const root = new Group();
  root.add(
    hra("#VHFSkinV1.2", "VH_F_skin", -0.3),
    hra("#VHFLiver", "#VHFLiver"),
    hra("#VHFVertebrae", "#VHFVertebrae"),
    hra("#VHFPelvis", "#VHFPelvis"),
    hra("#VHFSternum", "VH_F_sternum", 0.25),
    hra("#VHFManubrium", "VH_F_manubrium"),
  );
  return root;
};

const bones = (): Group => {
  const root = new Group();
  root.add(
    s0859("left second rib", "skeletal", "FMA_8012"),
    s0859("right twelfth rib", "skeletal", "FMA_8533"),
    s0859("set of costal cartilages", "skeletal", "FMA_85213"),
    s0859("sternum", "skeletal", "FMA_7485"),
    s0859("fifth thoracic vertebra", "skeletal", "FMA_9922"),
    s0859("left hip bone", "skeletal", "FMA_16587"),
    s0859("liver", "digestive", "UBERON_0002107"),
  );
  return root;
};

describe("prepareAtlas with the s0859 ribcage", () => {
  test("its ribs, cartilages and sternum join the skeleton layer; HRA's sternum gives way", () => {
    const prepared = prepareAtlas(
      hraFemale(),
      ATLASES["hra-f"],
      femaleSkeletonSupplement(bones()),
    );
    expect(prepared.parts.map((part) => [part.name, part.layer, part.group])).toEqual([
      ["#VHFLiver", "organs", "liver"],
      ["#VHFVertebrae", "skeleton", "vertebrae"],
      ["#VHFPelvis", "skeleton", "pelvis"],
      ["FMA_8012", "skeleton", "ribs"],
      ["FMA_8533", "skeleton", "ribs"],
      ["FMA_85213", "skeleton", "costalcartilages"],
      ["FMA_7485", "skeleton", "sternum"],
    ]);
    const added = prepared.parts.slice(3);
    expect(added.every((part) => part.system === "musculoskeletal")).toBe(true);
    expect(added.map((part) => part.ontologyId)).toEqual([
      "FMA:8012",
      "FMA:8533",
      "FMA:85213",
      "FMA:7485",
    ]);
    // One shared skeleton material set: the same look, fade and highlight.
    const spine = layerFadeUniforms(
      prepared.parts[1]!.mesh.material as MeshStandardMaterial,
    );
    expect(spine).toBe(prepared.uniforms.skeleton);
    for (const part of added) {
      expect(part.mesh.parent).toBe(prepared.root);
      expect(layerFadeUniforms(part.mesh.material as MeshStandardMaterial)).toBe(spine);
    }
    expect(prepared.groups.map((group) => group.label)).toContain("Costal cartilages");
    expect(
      partsFor({ kind: "groups", ids: ["ribs"] }, prepared.parts).map(
        (part) => part.name,
      ),
    ).toEqual(["FMA_8012", "FMA_8533"]);
    expect(
      partsFor({ kind: "system", ids: ["musculoskeletal"] }, prepared.parts),
    ).toHaveLength(6);
  });

  test("the box is the atlas's own, so the fit does not move", () => {
    const without = prepareAtlas(hraFemale(), ATLASES["hra-f"]);
    const withBones = prepareAtlas(
      hraFemale(),
      ATLASES["hra-f"],
      femaleSkeletonSupplement(bones()),
    );
    expect(withBones.box.min.toArray()).toEqual(without.box.min.toArray());
    expect(withBones.box.max.toArray()).toEqual(without.box.max.toArray());
  });

  test("without a supplement HRA female is prepared exactly as before", () => {
    const prepared = prepareAtlas(hraFemale(), ATLASES["hra-f"]);
    expect(prepared.parts.map((part) => part.name)).toEqual([
      "#VHFLiver",
      "#VHFVertebrae",
      "#VHFPelvis",
      "VH_F_sternum",
      "VH_F_manubrium",
    ]);
  });
});
