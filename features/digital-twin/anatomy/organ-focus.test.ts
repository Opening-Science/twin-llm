import { describe, expect, test } from "bun:test";

import { ATLAS_LOOKS } from "./atlas-look";
import {
  FOCUS_HEART_OPACITY,
  FOCUS_ORGAN_OPACITY,
  organFocusOpacity,
  organPartLook,
} from "./organ-focus";

describe("organ focus", () => {
  test("fades organs and vessels while keeping the HRA heart more visible", () => {
    expect(
      organFocusOpacity({ system: "cardiovascular", group: "heart" }, true, false),
    ).toBe(0.9);
    expect(
      organFocusOpacity({ system: "cardiovascular", group: null }, true, false),
    ).toBe(0.17);
    expect(organFocusOpacity({ system: "respiratory", group: null }, true, false)).toBe(
      0.12,
    );
  });

  test("keeps the merged cardiovascular mesh visible when a fitted atlas has no heart mask", () => {
    expect(organFocusOpacity({ system: "cardiovascular", group: null }, true, true)).toBe(
      0.9,
    );
    expect(organFocusOpacity({ system: "respiratory", group: null }, true, true)).toBe(
      0.12,
    );
  });

  test("keeps the highlighted organ opaque so a deep organ can be seen", () => {
    expect(
      organFocusOpacity({ system: "metabolic", group: "pancreas" }, true, false, true),
    ).toBe(1);
    expect(
      organFocusOpacity({ system: "cardiovascular", group: null }, true, false, true),
    ).toBe(1);
    expect(
      organFocusOpacity({ system: "metabolic", group: "pancreas" }, true, false, false),
    ).toBe(0.12);
  });

  test("restores normal opacity outside focus mode", () => {
    expect(
      organFocusOpacity({ system: "cardiovascular", group: "heart" }, false, false),
    ).toBe(1);
    expect(organFocusOpacity({ system: "respiratory", group: null }, false, false)).toBe(
      1,
    );
  });
});

describe("organPartLook: the heart focus on both of Your Twin's paths", () => {
  const look = ATLAS_LOOKS["hra-m"];
  const at = (
    part: Parameters<typeof organPartLook>[0]["part"],
    focus: boolean,
  ): ReturnType<typeof organPartLook> =>
    organPartLook({
      focus,
      look,
      part,
      lit: false,
      anyLit: false,
      base: "solid",
      mergedHeartWithoutMask: false,
    });

  test("under the focus the other organs turn to glass and the heart stays", () => {
    const liver = at({ layer: "organs", system: "digestive", group: "liver" }, true);
    expect(liver).toEqual({
      opacity: FOCUS_ORGAN_OPACITY,
      mode: "blend",
      glucoseHeart: true,
    });
    const heart = at({ layer: "organs", system: "cardiovascular", group: "heart" }, true);
    expect(heart.opacity).toBe(FOCUS_HEART_OPACITY);
  });

  test("without it the atlas look decides and the glucose heart is off", () => {
    const liver = at({ layer: "organs", system: "digestive", group: "liver" }, false);
    expect(liver).toEqual({ opacity: 1, mode: "solid", glucoseHeart: false });
  });

  test("the focus never touches the skin and bones", () => {
    const rib = at({ layer: "skeleton", system: "musculoskeletal", group: null }, true);
    expect(rib.glucoseHeart).toBe(false);
    expect(rib.opacity).toBe(look.skeletonOpacity);
  });
});
