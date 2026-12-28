import { describe, expect, test } from "bun:test";

import { atlasPartList, GLB_JSON_OFFSET, glbJsonLength, sideOf } from "./atlas-part-list";

/** A node as the HRA atlas files write one. */
const node = (name: string, group: string, ontologyid = "-") => ({
  name,
  mesh: 0,
  extras: { anatomical_structure_of: group, ontologyid, label: "kidney capsule" },
});

/** The start of a GLB whose JSON chunk is `json`. */
const glbHead = (json: Uint8Array, magic = 0x46546c67, type = 0x4e4f534a): Uint8Array => {
  const head = new Uint8Array(GLB_JSON_OFFSET);
  const view = new DataView(head.buffer);
  view.setUint32(0, magic, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, GLB_JSON_OFFSET + json.byteLength, true);
  view.setUint32(12, json.byteLength, true);
  view.setUint32(16, type, true);
  return head;
};

describe("glbJsonLength", () => {
  const json = new TextEncoder().encode('{"nodes":[]}');

  test("reads the JSON chunk's length from a GLB's first 20 bytes", () => {
    expect(glbJsonLength(glbHead(json))).toBe(json.byteLength);
  });

  test("is null for anything that is not a GLB starting with JSON", () => {
    expect(glbJsonLength(glbHead(json, 0x12345678))).toBeNull();
    expect(glbJsonLength(glbHead(json, 0x46546c67, 0x004e4942))).toBeNull();
    expect(glbJsonLength(new Uint8Array(8))).toBeNull();
  });
});

describe("sideOf", () => {
  test("reads the side from the group key", () => {
    expect(sideOf("#VHFLeftKidneyV1.1", "#VHFLeftKidneyV1.1")).toBe("left");
    expect(sideOf("#VHFKneeLigamentsRight", "x")).toBe("right");
  });

  test("reads it from the node's name: a word, or one capital letter", () => {
    expect(sideOf(null, "VH_F_right_ureter")).toBe("right");
    expect(sideOf("MinorCalyx", "VH_F_minor_calyx_R_c")).toBe("right");
    expect(sideOf(null, "VH_M_renal_pelvis_L")).toBe("left");
  });

  test("reads it from a node named by its group key, as the viewer has it", () => {
    expect(sideOf(null, "#VHMRightKidney")).toBe("right");
  });

  test("is null for a part that is not one of two", () => {
    expect(sideOf("#VHFLiver", "#VHFLiver")).toBeNull();
    expect(sideOf(null, "VH_F_optic_chiasm")).toBeNull();
    // A small letter at the end is a sub-part mark, not a side.
    expect(sideOf(null, "VH_F_minor_calyx_c")).toBeNull();
  });
});

describe("atlasPartList", () => {
  const gltf = {
    nodes: [
      node("#VHFLeftKidneyV1.1", "#VHFLeftKidneyV1.1", "UBERON:0002015"),
      node("#VHFRightKidneyV1.1", "#VHFRightKidneyV1.1", "UBERON:0002015"),
      node("VH_F_renal_pelvis_R", "#VHFRenalPelvis"),
      node("VH_F_minor_calyx_R_c", "-", "UBERON:0001227"),
      node("#VHFAllenBrain", "#VHFAllenBrain"),
      node("VH_F_skin", "#VHFSkin"),
      node("#VHFPlacenta", "#VHFPlacenta"),
      node("VH_F_left_anterolateral_segment", "-"),
      {
        name: "a group without a mesh",
        extras: { anatomical_structure_of: "#VHFLiver" },
      },
    ],
  };
  const parts = atlasPartList(gltf);

  test("lists each drawn part with its group, a reader's name and its side", () => {
    expect(parts.map(({ group, label, side }) => [group, label, side])).toEqual([
      ["kidney", "Kidney", "left"],
      ["kidney", "Kidney", "right"],
      ["renalpelvis", "Renal pelvis", "right"],
      ["minorcalyx", "Minor calyx", "right"],
      ["allenbrain", "Allen brain", null],
    ]);
  });

  test("leaves out what the viewer never draws: the atlas skin, hidden groups, nodes without a mesh", () => {
    const groups = parts.map((part) => part.group);
    expect(groups).not.toContain("skin");
    expect(groups).not.toContain("placenta");
    expect(groups).not.toContain("liversegment");
    expect(groups).not.toContain("liver");
  });

  test("keeps the ontology id and drops HRA's placeholder", () => {
    expect(parts[0]?.ontologyId).toBe("UBERON:0002015");
    expect(parts[2]?.ontologyId).toBeNull();
  });

  test("a mesh node without extras takes its parent's, as the loader's objects do", () => {
    const nested = {
      nodes: [
        {
          name: "#VHFLiver",
          children: [1],
          extras: { anatomical_structure_of: "#VHFLiver" },
        },
        { name: "Mesh_0", mesh: 3 },
      ],
    };
    expect(atlasPartList(nested).map((part) => [part.name, part.group])).toEqual([
      ["#VHFLiver", "liver"],
    ]);
  });

  test("gives each part's middle from the bounds written beside its mesh: scaled, turned, moved", () => {
    const placed = {
      meshes: [
        {
          primitives: [{ attributes: { POSITION: 0 } }, { attributes: { POSITION: 1 } }],
        },
      ],
      accessors: [
        { min: [0, 0, 0], max: [1, 1, 1] },
        { min: [1, 0, 0], max: [3, 1, 1] },
      ],
      nodes: [
        // Bounds 0..3, 0..1, 0..1: middle (1.5, 0.5, 0.5).
        { ...node("#VHFLiver", "#VHFLiver"), scale: [2, 2, 2], translation: [10, 0, 0] },
        // A quarter turn about Z takes +X to +Y.
        {
          ...node("#VHFSpleen", "#VHFSpleen"),
          rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
        },
        // The same placement written as a matrix, column by column.
        {
          ...node("#VHFThymus", "#VHFThymus"),
          matrix: [2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 10, 0, 0, 1],
        },
      ],
    };
    const [liver, spleen, thymus] = atlasPartList(placed);
    expect(liver?.centre).toEqual([13, 1, 1]);
    expect(spleen?.centre?.[0]).toBeCloseTo(-0.5);
    expect(spleen?.centre?.[1]).toBeCloseTo(1.5);
    expect(spleen?.centre?.[2]).toBeCloseTo(0.5);
    expect(thymus?.centre).toEqual([13, 1, 1]);
  });

  test("gives no middle where the file does not say, or the node hangs under another", () => {
    expect(parts.every((part) => part.centre === null)).toBe(true);
    const nested = {
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ min: [0, 0, 0], max: [1, 1, 1] }],
      nodes: [
        {
          name: "#VHFLiver",
          children: [1],
          extras: { anatomical_structure_of: "#VHFLiver" },
        },
        { name: "Mesh_0", mesh: 0 },
      ],
    };
    expect(atlasPartList(nested)[0]?.centre).toBeNull();
  });

  test("gives an empty list for anything that is not a glTF document", () => {
    expect(atlasPartList(null)).toEqual([]);
    expect(atlasPartList({ nodes: "none" })).toEqual([]);
  });
});
