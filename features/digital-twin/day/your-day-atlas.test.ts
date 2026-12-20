import { describe, expect, test } from "bun:test";

import { normaliseGroup } from "@/packages/anatomy/hra-groups";
import { ORGAN_GROUPS } from "@/packages/anatomy/twin-focus";
import { REGION_ANATOMY } from "@/packages/biomarkers/region-anatomy";
import { VITAL_ANATOMY } from "@/packages/biomarkers/vitals";

import { MALE_ATLAS_ON_FEMALE, NO_FEMALE_ATLAS } from "../anatomy/anatomy-copy";
import {
  isOrganAtlas,
  NO_FAILED_ATLASES,
  YOUR_DAY_ORGAN_ATLAS,
  yourDayAtlas,
  yourDayAtlasChain,
  yourDayAtlasNeedsRetry,
  yourDayAtlasNote,
  yourDayAvailability,
} from "./your-day-atlas";

const NONE = new Set<never>();

describe("yourDayAtlasChain", () => {
  test("a female body gets HRA female, then HRA male, then BodyParts3D", () => {
    expect(yourDayAtlasChain("female", true)).toEqual(["hra-f", "hra-m", "bodyparts3d"]);
  });

  test("a male body and a scan of unknown sex keep HRA male, as before", () => {
    expect(YOUR_DAY_ORGAN_ATLAS).toBe("hra-m");
    expect(yourDayAtlasChain("male", true)).toEqual(["hra-m", "bodyparts3d"]);
    expect(yourDayAtlasChain(null, true)).toEqual(["hra-m", "bodyparts3d"]);
  });

  test("Twin Recap keeps BodyParts3D for every body", () => {
    expect(yourDayAtlasChain("female", false)).toEqual(["bodyparts3d"]);
    expect(yourDayAtlasChain("male", false)).toEqual(["bodyparts3d"]);
  });
});

describe("yourDayAtlas", () => {
  const female = yourDayAtlasChain("female", true);

  test("takes the first atlas that has not failed", () => {
    expect(yourDayAtlas(female, NONE)).toBe("hra-f");
    expect(yourDayAtlas(female, new Set(["hra-f"]))).toBe("hra-m");
    expect(yourDayAtlas(female, new Set(["hra-f", "hra-m"]))).toBe("bodyparts3d");
  });

  test("stays on the last one once everything has failed", () => {
    expect(yourDayAtlas(female, new Set(["hra-f", "hra-m", "bodyparts3d"]))).toBe(
      "bodyparts3d",
    );
  });

  test("both HRA donors pick organs; BodyParts3D does not", () => {
    expect(isOrganAtlas("hra-f")).toBe(true);
    expect(isOrganAtlas("hra-m")).toBe(true);
    expect(isOrganAtlas("bodyparts3d")).toBe(false);
  });
});

describe("yourDayAtlasNote", () => {
  test("silent when the donor matches the body or the sex is not known", () => {
    expect(yourDayAtlasNote("female", "hra-f", NONE)).toBeNull();
    expect(yourDayAtlasNote("male", "hra-m", NONE)).toBeNull();
    expect(yourDayAtlasNote(null, "hra-m", NONE)).toBeNull();
  });

  test("says so when a female body falls back to a male atlas", () => {
    expect(yourDayAtlasNote("female", "hra-m", new Set(["hra-f"]))).toBe(NO_FEMALE_ATLAS);
    expect(yourDayAtlasNote("female", "bodyparts3d", new Set(["hra-f", "hra-m"]))).toBe(
      NO_FEMALE_ATLAS,
    );
    // Your Twin's wording, should a male atlas ever show with HRA female loadable.
    expect(yourDayAtlasNote("female", "hra-m", NONE)).toBe(MALE_ATLAS_ON_FEMALE);
  });
});

/**
 * The organ-group keys of the pinned HRA female atlas (`hra.ao.glb`), read
 * from each node's `anatomical_structure_of` extra and passed through
 * `normaliseGroup`. Your Day's picks, focus organs, bones and vital halos
 * name these keys, so each one it uses must be here.
 */
const HRA_F_GROUP_SOURCES = [
  "#VHFAllenBrain",
  "#VHFBloodVasculature",
  "#VHFBrain",
  "#VHFHeartV1.1",
  "#VHFRightKidneyV1.1",
  "#VHFLeftKnee",
  "#VHFLiver",
  "#VHFLungV1.2",
  "#VHFManubrium",
  "#VHFPancreas",
  "#VHFPelvis",
  "#VHFSternum",
  "#VHFTrachea",
  "#VHFVertebrae",
] as const;

describe("Your Day's organ keys on HRA female", () => {
  const groups = new Set(HRA_F_GROUP_SOURCES.map(normaliseGroup));

  test("every focus organ has a mesh to pick, frame and light", () => {
    for (const ids of Object.values(ORGAN_GROUPS))
      for (const id of ids) expect(groups).toContain(id);
  });

  test("the bone view and the vital halos find their groups", () => {
    for (const id of REGION_ANATOMY.bone.target?.hraGroups ?? [])
      expect(groups).toContain(id);
    for (const vital of Object.values(VITAL_ANATOMY))
      for (const id of vital.hraGroups) expect(groups).toContain(id);
  });
});

describe("yourDayAtlasNeedsRetry: a Try again clears a failed atlas (#1069)", () => {
  test("a failed atlas, a failed view or unplaced vessels load again", () => {
    const hraFemaleFailed = new Set(["hra-f" as const]);
    expect(
      yourDayAtlasNeedsRetry({
        failed: hraFemaleFailed,
        status: "ready",
        vesselsPlaced: true,
      }),
    ).toBe(true);
    expect(
      yourDayAtlasNeedsRetry({ failed: NONE, status: "error", vesselsPlaced: true }),
    ).toBe(true);
    expect(
      yourDayAtlasNeedsRetry({ failed: NONE, status: "ready", vesselsPlaced: false }),
    ).toBe(true);
  });

  test("a body drawn on its own atlas is left alone", () => {
    expect(
      yourDayAtlasNeedsRetry({ failed: NONE, status: "ready", vesselsPlaced: true }),
    ).toBe(false);
  });

  test("after the retry clears the failures, a female body tries HRA female first again", () => {
    const chain = yourDayAtlasChain("female", true);
    expect(yourDayAtlas(chain, new Set(["hra-f" as const]))).toBe("hra-m");
    expect(yourDayAtlas(chain, NO_FAILED_ATLASES)).toBe("hra-f");
  });
});

describe("yourDayAvailability: only a failed load offers a Try again", () => {
  const base = {
    webgl: true,
    contextLost: false,
    status: "loading" as const,
    drawnHere: false,
  };

  test("every atlas failed: failed, which a Try again can mend", () => {
    expect(yourDayAvailability({ ...base, status: "error" })).toBe("failed");
  });

  test("no WebGL or a lost context: unavailable, even when the load failed too", () => {
    expect(yourDayAvailability({ ...base, webgl: false, status: "error" })).toBe(
      "unavailable",
    );
    expect(yourDayAvailability({ ...base, contextLost: true })).toBe("unavailable");
  });

  test("ready once drawn for this handoff, loading before", () => {
    expect(yourDayAvailability({ ...base, status: "ready", drawnHere: true })).toBe(
      "ready",
    );
    expect(yourDayAvailability({ ...base, status: "ready" })).toBe("loading");
  });
});
