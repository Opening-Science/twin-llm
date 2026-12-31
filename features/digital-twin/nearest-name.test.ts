import { describe, expect, test } from "bun:test";

import { nearestNames, slipsBetween } from "./nearest-name";

const NAMES = [
  "Brain",
  "Heart",
  "Liver",
  "Kidney",
  "Small intestine",
  "Large intestine",
  "Eye",
  "Eye nerves",
];

describe("slipsBetween", () => {
  test("counts a letter left out, added or changed, and two swapped, as one each", () => {
    expect(slipsBetween("brain", "brain")).toBe(0);
    expect(slipsBetween("livr", "liver")).toBe(1);
    expect(slipsBetween("liiver", "liver")).toBe(1);
    expect(slipsBetween("lover", "liver")).toBe(1);
    expect(slipsBetween("brian", "brain")).toBe(1);
    expect(slipsBetween("", "eye")).toBe(3);
  });
});

describe("nearestNames", () => {
  test("finds the name a slip away", () => {
    expect(nearestNames("brian", NAMES)).toEqual(["Brain"]);
    expect(nearestNames("kidny", NAMES)).toEqual(["Kidney"]);
    expect(nearestNames("livr", NAMES)).toEqual(["Liver"]);
  });

  test("compares letters only, whatever joins the words", () => {
    expect(nearestNames("small-intestin", NAMES)).toEqual(["Small intestine"]);
  });

  test("offers each name that is equally close", () => {
    expect(nearestNames("intestne", NAMES)).toEqual([
      "Small intestine",
      "Large intestine",
    ]);
  });

  test("a whole name comes before a word of a longer one", () => {
    expect(nearestNames("liver", ["Liver ducts", "Liver"])).toEqual(["Liver"]);
  });

  test("offers nothing for a word that is far from all, too short, or empty", () => {
    expect(nearestNames("clavicle", NAMES)).toEqual([]);
    expect(nearestNames("ey", NAMES)).toEqual([]);
    expect(nearestNames("  ", NAMES)).toEqual([]);
    expect(nearestNames("b".repeat(500), NAMES)).toEqual([]);
  });

  test("a short word must be exactly a word of a longer name", () => {
    expect(nearestNames("nose", ["Mesenteric lymph node"])).toEqual([]);
    expect(nearestNames("node", ["Mesenteric lymph node"])).toEqual([
      "Mesenteric lymph node",
    ]);
    expect(nearestNames("blader", ["Urinary bladder"])).toEqual(["Urinary bladder"]);
  });

  test("offers nothing when too many are equally close", () => {
    expect(nearestNames("vein", ["Vein A", "Vein B", "Vein C", "Vein D"])).toEqual([]);
  });
});
