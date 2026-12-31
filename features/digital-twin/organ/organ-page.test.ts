import { describe, expect, test } from "bun:test";

import { type AtlasPartEntry, type Point, type Side } from "./atlas-part-list";
import {
  BOTH_SIDES,
  NEARBY_MAX,
  NEARBY_REACH_M,
  organAtlasOrder,
  organPageHref,
  organPageModel,
  organPagesNear,
  pageKeyOfGroup,
  parseOrganSlug,
  partOnPage,
  pickedPartHref,
} from "./organ-page";

const part = (
  group: string,
  label: string,
  side: Side | null = null,
  system: AtlasPartEntry["system"] = "endocrine",
  centre: Point | null = null,
): AtlasPartEntry => ({
  name: `${group}-${side ?? "one"}`,
  group,
  label,
  side,
  layer: "organs",
  system,
  ontologyId: null,
  centre,
});

/** The urinary parts as both HRA atlases have them, and a few other organs. */
const ATLAS: readonly AtlasPartEntry[] = [
  part("kidney", "Kidney", "left"),
  part("kidney", "Kidney", "right"),
  part("renalpelvis", "Renal pelvis", "left"),
  part("renalpelvis", "Renal pelvis", "right"),
  ...(["left", "right"] as const).flatMap((side) => [
    part("majorcalyx", "Major calyx", side),
    part("majorcalyx", "Major calyx", side),
    part("minorcalyx", "Minor calyx", side),
    part("minorcalyx", "Minor calyx", side),
    part("minorcalyx", "Minor calyx", side),
    part("ureter", "Ureter", side),
  ]),
  part("urinarybladder", "Urinary bladder"),
  part("thymus", "Thymus"),
  part("allenbrain", "Allen brain", null, "nervous"),
  part("brain", "Brain", null, "nervous"),
  part("spinalcord", "Spinal cord", null, "nervous"),
  part("liver", "Liver", null, "metabolic"),
  part("spleen", "Spleen", null, "metabolic"),
];

describe("an organ page's address", () => {
  test("names the organ, and one of a pair by its side", () => {
    expect(organPageHref({ key: "kidney", side: "right" })).toBe(
      "/digital-twin/organ/right-kidney",
    );
    expect(organPageHref({ key: "brain", side: null }, "hra-m")).toBe(
      "/digital-twin/organ/brain?atlas=hra-m",
    );
  });

  test("reads back as the same organ", () => {
    expect(parseOrganSlug("right-kidney")).toEqual({ key: "kidney", side: "right" });
    expect(parseOrganSlug("smallintestine")).toEqual({
      key: "smallintestine",
      side: null,
    });
  });

  test("is refused when it is not a part's key", () => {
    for (const slug of [
      "",
      "Kidney",
      "kidney/1",
      "../etc",
      "right-",
      "a",
      "x".repeat(49),
    ]) {
      expect(parseOrganSlug(slug)).toBeNull();
    }
  });

  test("a part picked on Body opens its page on the atlas it was picked on", () => {
    expect(pickedPartHref("kidney", "hra-f")).toBe(
      "/digital-twin/organ/kidney?atlas=hra-f",
    );
    // The whole brain is HRA's `allenbrain` group; its page is the brain's.
    expect(pickedPartHref("allenbrain", "hra-m")).toBe(
      "/digital-twin/organ/brain?atlas=hra-m",
    );
    expect(pickedPartHref("kidney", "bodyparts3d")).toBeNull();
    expect(pickedPartHref(null, "hra-f")).toBeNull();
  });
});

describe("organPageModel", () => {
  test("the right kidney: its own parts on its side, as the drawing names them", () => {
    const page = organPageModel({ key: "kidney", side: "right" }, ATLAS);
    expect(page?.title).toBe("Right kidney");
    expect(page?.main).toEqual(["kidney"]);
    expect(page?.glass).toBe(true);
    expect(page?.parts.map(({ label, count }) => [label, count])).toEqual([
      ["Kidney", 1],
      ["Renal pelvis", 1],
      ["Major calyx", 2],
      ["Minor calyx", 3],
      ["Ureter", 1],
    ]);
  });

  test("each attached part links to its own page on the same side; the organ itself does not", () => {
    const page = organPageModel({ key: "kidney", side: "right" }, ATLAS);
    expect(page?.parts.map((one) => one.href)).toEqual([
      null,
      "/digital-twin/organ/right-renalpelvis",
      "/digital-twin/organ/right-majorcalyx",
      "/digital-twin/organ/right-minorcalyx",
      "/digital-twin/organ/right-ureter",
    ]);
  });

  test("nearby: the other kidney first, then what lies along the same path and is not in the picture", () => {
    const page = organPageModel({ key: "kidney", side: "right" }, ATLAS);
    expect(page?.nearby.map((link) => link.label)).toEqual([
      "Left kidney",
      "Urinary bladder",
    ]);
    expect(page?.nearby[1]?.href).toBe("/digital-twin/organ/urinarybladder");
    // Filed under the same system by HRA's table, but neither on the kidney's path nor close.
    expect(page?.nearby.map((link) => link.label)).not.toContain("Thymus");
  });

  test("a part on a side's page keeps that side behind its plain name", () => {
    const page = organPageModel({ key: "ureter", side: "right" }, ATLAS);
    expect(page?.nearby).toContainEqual({
      label: "Renal pelvis",
      href: "/digital-twin/organ/right-renalpelvis",
    });
  });

  test("one of a pair links to the other side and to both", () => {
    const page = organPageModel({ key: "kidney", side: "right" }, ATLAS);
    expect(page?.sides).toEqual([
      { label: "Left kidney", href: "/digital-twin/organ/left-kidney" },
      { label: BOTH_SIDES, href: "/digital-twin/organ/kidney" },
    ]);
  });

  test("without a side a paired organ shows both and links to each", () => {
    const page = organPageModel({ key: "kidney", side: null }, ATLAS);
    expect(page?.title).toBe("Kidney");
    expect(page?.parts[0]?.count).toBe(2);
    expect(page?.parts.find((one) => one.group === "minorcalyx")?.count).toBe(6);
    expect(page?.sides.map((link) => link.label)).toEqual([
      "Left kidney",
      "Right kidney",
    ]);
  });

  test("the brain is HRA's whole-brain group with the optic chiasm beside it, drawn solid", () => {
    const page = organPageModel({ key: "brain", side: null }, ATLAS);
    expect(page?.title).toBe("Brain");
    expect(page?.main).toEqual(["allenbrain"]);
    expect(page?.attached).toEqual(["brain"]);
    expect(page?.glass).toBe(false);
    expect(page?.sides).toEqual([]);
    expect(page?.nearby.map((link) => link.label)).toEqual(["Spinal cord"]);
    // HRA files the chiasm under the brain's own key: named for what it is, no link to itself.
    expect(page?.parts).toEqual([
      { group: "allenbrain", label: "Brain", count: 1, href: null },
      { group: "brain", label: "Optic chiasm", count: 1, href: null },
    ]);
  });

  test("then the organs that lie within reach in the atlas, the closest first", () => {
    const at = (x: number): Point => [x, 1, 0];
    const page = organPageModel({ key: "sternum", side: null }, [
      part("sternum", "Sternum", null, "musculoskeletal", at(0)),
      part("lung", "Lung", null, "respiratory", at(0.15)),
      part("heart", "Heart", null, "cardiovascular", at(0.05)),
      part("thymus", "Thymus", null, "endocrine", at(NEARBY_REACH_M)),
      // The same body system, but a leg's length away.
      part("musclesknee", "Knee muscles", null, "musculoskeletal", at(0.6)),
      // Nobody knows where it lies, so it is not called nearby.
      part("spleen", "Spleen", null, "metabolic"),
    ]);
    expect(page?.nearby.map((link) => link.label)).toEqual(["Heart", "Lung", "Thymus"]);
  });

  test("a pair is measured from each of its sides, not from the spine between them", () => {
    const entries = [
      part("kidney", "Kidney", "left", "endocrine", [0.1, 1, 0]),
      part("kidney", "Kidney", "right", "endocrine", [-0.1, 1, 0]),
      part("spleen", "Spleen", null, "metabolic", [0.25, 1, 0]),
      part("liver", "Liver", null, "metabolic", [-0.25, 1, 0]),
    ];
    const labels = (side: Side | null) =>
      organPageModel({ key: "kidney", side }, entries)?.nearby.map((link) => link.label);
    expect(labels("left")).toEqual(["Right kidney", "Spleen"]);
    expect(labels("right")).toEqual(["Left kidney", "Liver"]);
    expect(labels(null)).toEqual(["Left kidney", "Right kidney", "Spleen", "Liver"]);
  });

  test("what lies on the organ's path comes before what merely lies close", () => {
    const page = organPageModel({ key: "heart", side: null }, [
      part("heart", "Heart", null, "cardiovascular", [0, 1, 0]),
      part("thymus", "Thymus", null, "endocrine", [0, 1.01, 0]),
      part("lung", "Lung", null, "respiratory", [0.1, 1, 0]),
    ]);
    expect(page?.nearby.map((link) => link.label)).toEqual(["Lung", "Thymus"]);
  });

  test("a part already in the picture is not offered as nearby", () => {
    const page = organPageModel({ key: "knee", side: null }, [
      part("knee", "Knee", null, "musculoskeletal", [0, 0.5, 0]),
      part("kneeligaments", "Knee ligaments", null, "musculoskeletal", [0, 0.5, 0]),
    ]);
    expect(page?.attached).toEqual(["kneeligaments"]);
    expect(page?.nearby).toEqual([]);
  });

  test("an attached part has a page of its own", () => {
    const page = organPageModel({ key: "minorcalyx", side: "left" }, ATLAS);
    expect(page?.title).toBe("Left minor calyx");
    expect(page?.parts).toEqual([
      { group: "minorcalyx", label: "Minor calyx", count: 3, href: null },
    ]);
  });

  test("links keep the atlas a reader asked for", () => {
    const page = organPageModel({ key: "kidney", side: "left" }, ATLAS, "hra-m");
    expect(page?.nearby[0]?.href).toBe("/digital-twin/organ/right-kidney?atlas=hra-m");
  });

  test("never more nearby links than the row holds", () => {
    const many = ["mouth", "smallintestine", "largeintestine", "colon"].map((group) =>
      part(group, group, null, "digestive"),
    );
    const page = organPageModel({ key: "smallintestine", side: null }, [
      ...many,
      part("liver", "Liver", null, "metabolic"),
      part("gallbladder", "Gallbladder", null, "metabolic"),
      part("pancreas", "Pancreas", null, "metabolic"),
    ]);
    expect(page?.nearby.length).toBeLessThanOrEqual(NEARBY_MAX);
  });

  test("is null for a part the atlas lacks, and for a side an unpaired organ has not", () => {
    expect(organPageModel({ key: "prostate", side: null }, ATLAS)).toBeNull();
    expect(organPageModel({ key: "liver", side: "left" }, ATLAS)).toBeNull();
  });
});

describe("what the picture keeps", () => {
  const right = organPageModel({ key: "kidney", side: "right" }, ATLAS)!;

  test("the organ on its side is the main part; the other side is left out", () => {
    expect(partOnPage(right, { group: "kidney", name: "k" }, "right")).toBe("main");
    expect(partOnPage(right, { group: "kidney", name: "k" }, "left")).toBeNull();
  });

  test("attached parts follow the side; other organs are left out", () => {
    expect(partOnPage(right, { group: "minorcalyx", name: "c" }, "right")).toBe(
      "attached",
    );
    expect(partOnPage(right, { group: "minorcalyx", name: "c" }, "left")).toBeNull();
    expect(partOnPage(right, { group: "liver", name: "l" }, null)).toBeNull();
    expect(partOnPage(right, { group: null, name: "bodyparts3d" }, null)).toBeNull();
  });

  test("the whole brain keeps the chiasm, which has no side", () => {
    const brain = organPageModel({ key: "brain", side: null }, ATLAS)!;
    expect(partOnPage(brain, { group: "allenbrain", name: "b" }, null)).toBe("main");
    expect(partOnPage(brain, { group: "brain", name: "c" }, null)).toBe("attached");
  });
});

describe("which atlas a page is drawn from", () => {
  test("the HRA atlases only, the one asked for first", () => {
    expect(organAtlasOrder(null)).toEqual(["hra-f", "hra-m"]);
    expect(organAtlasOrder("hra-m")).toEqual(["hra-m", "hra-f"]);
    // BodyParts3D is one mesh per system: it has no single organs.
    expect(organAtlasOrder("bodyparts3d")).toEqual(["hra-f", "hra-m"]);
  });

  test("a group's page is its own key, except the whole brain", () => {
    expect(pageKeyOfGroup("allenbrain")).toBe("brain");
    expect(pageKeyOfGroup("ureter")).toBe("ureter");
  });
});

describe("the pages a misspelled address may have meant", () => {
  test("the organ whose name is a slip away, on the atlas asked for", () => {
    expect(organPagesNear("brian", ATLAS)).toEqual([
      { label: "Brain", href: "/digital-twin/organ/brain" },
    ]);
    expect(organPagesNear("livr", ATLAS, "hra-m")).toEqual([
      { label: "Liver", href: "/digital-twin/organ/liver?atlas=hra-m" },
    ]);
  });

  test("keeps the side where the organ has one", () => {
    expect(organPagesNear("right-kidny", ATLAS)).toEqual([
      { label: "Right kidney", href: "/digital-twin/organ/right-kidney" },
    ]);
    expect(organPagesNear("right-livr", ATLAS)).toEqual([
      { label: "Liver", href: "/digital-twin/organ/liver" },
    ]);
  });

  test("reads a name written with capitals, spaces or hyphens", () => {
    for (const slug of ["Urinary-Bladder", "urinary%20bladder", "urinary_blader"]) {
      expect(organPagesNear(slug, ATLAS)).toEqual([
        { label: "Urinary bladder", href: "/digital-twin/organ/urinarybladder" },
      ]);
    }
  });

  test("a brain's area with a page, where the atlas has a brain", () => {
    const areas = [
      { key: "frontal-lobe", label: "Frontal lobe" },
      { key: "cerebellum", label: "Cerebellum" },
    ];
    expect(organPagesNear("frontl-lobe", ATLAS, "hra-f", areas)).toEqual([
      { label: "Frontal lobe", href: "/digital-twin/organ/frontal-lobe?atlas=hra-f" },
    ]);
    expect(organPagesNear("cerebelum", ATLAS, null, areas)).toEqual([
      { label: "Cerebellum", href: "/digital-twin/organ/cerebellum" },
    ]);
    expect(organPagesNear("brian", ATLAS, null, areas)).toEqual([
      { label: "Brain", href: "/digital-twin/organ/brain" },
    ]);
    const noBrain = ATLAS.filter((part) => pageKeyOfGroup(part.group) !== "brain");
    expect(organPagesNear("cerebelum", noBrain, null, areas)).toEqual([]);
  });

  test("nothing for a part that is close to no organ here", () => {
    expect(organPagesNear("clavicle", ATLAS)).toEqual([]);
  });
});
