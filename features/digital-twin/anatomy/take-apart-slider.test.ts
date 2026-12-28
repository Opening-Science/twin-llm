import { describe, expect, test } from "bun:test";
import { Box3 } from "three";

import { STOPS } from "@/packages/anatomy/take-apart";

import { SKELETON_CREDIT, takeApartSourceRole } from "./anatomy-copy";
import { takeApartCredit, takeApartValue, takeApartValueText } from "./take-apart-slider";
import {
  apartAtlasStep,
  apartViewOf,
  createTakeApartStore,
  TAKE_APART_START,
  takeApartMissing,
} from "./take-apart-store";

describe("the take-apart slider", () => {
  test("a screen reader hears the stop, or the two stops it is between", () => {
    expect(takeApartValueText(0)).toBe("Whole");
    expect(takeApartValueText(0.5)).toBe("Layers");
    expect(takeApartValueText(1)).toBe("Every piece");
    expect(takeApartValueText(0.25)).toBe("Between Whole and Layers");
    expect(takeApartValueText(0.8)).toBe("Between Layers and Every piece");
  });

  test("with reduced motion it goes straight to the nearest stop", () => {
    expect(takeApartValue(0.3, true)).toBe(STOPS.layers);
    expect(takeApartValue(0.1, true)).toBe(STOPS.body);
    expect(takeApartValue(0.9, true)).toBe(STOPS.pieces);
    expect(takeApartValue(0.3, false)).toBe(0.3);
  });

  test("every source on screen has its credit", () => {
    expect(takeApartCredit("s0859", true)).toBe(SKELETON_CREDIT);
    for (const source of ["hra", "bodyparts3d", "anny"] as const)
      expect(takeApartCredit(source, false).length).toBeGreaterThan(20);
  });

  test("the camera's view changes at a stop, not on every step of a drag", () => {
    const store = createTakeApartStore();
    expect(apartViewOf(store.get())).toBe("whole");
    store.set({ t: 0.45 });
    expect(apartViewOf(store.get())).toBe("layers:loading");
    store.set({ t: 0.5, status: "ready" });
    expect(apartViewOf(store.get())).toBe("layers:loading");
    expect(apartViewOf({ ...TAKE_APART_START, t: 0.95, frames: null })).toBe(
      "pieces:loading",
    );
    // New frames (the atlas moved, the grid laid out again): the camera follows.
    const frames = { body: new Box3(), layers: new Box3(), pieces: new Box3() };
    expect(apartViewOf({ ...TAKE_APART_START, t: 0.5, frames, framesVersion: 2 })).toBe(
      "layers#2",
    );
  });

  test("the store tells its listeners only when something changed", () => {
    const store = createTakeApartStore();
    let calls = 0;
    store.subscribe(() => (calls += 1));
    store.set({ t: 0 });
    store.set({ t: 0.2 });
    store.set({ t: 0.2 });
    expect(calls).toBe(1);
  });
});

describe("what each source gives", () => {
  test("his vessels are named as BodyParts3D's, as hers are", () => {
    expect(takeApartSourceRole("bodyparts3d", false)).toContain("vessels");
    expect(takeApartSourceRole("bodyparts3d", true)).toContain("Vessels");
    expect(takeApartSourceRole("s0859", true)).toBe("Ribcage");
  });
});

describe("the slider on an atlas other than HRA (the default male on BodyParts3D)", () => {
  const base = {
    shown: "bodyparts3d" as const,
    chosen: false,
    hra: "hra-m" as const,
    missing: false,
    borrowed: null,
  };

  test("the first move borrows HRA without choosing it, keeping what to return to", () => {
    expect(apartAtlasStep({ ...base, t: 0 })).toBeNull();
    expect(apartAtlasStep({ ...base, t: 0.3 })).toEqual({
      kind: "borrow",
      atlasId: "hra-m",
      keep: { atlasId: "bodyparts3d", chosen: false },
    });
  });

  test("back at 0 the atlas it borrowed from returns, as chosen as it was", () => {
    const borrowed = { atlasId: "bodyparts3d" as const, chosen: false };
    expect(apartAtlasStep({ ...base, shown: "hra-m", borrowed, t: 0.5 })).toBeNull();
    expect(apartAtlasStep({ ...base, shown: "hra-m", borrowed, t: 0 })).toEqual({
      kind: "return",
      atlasId: "bodyparts3d",
      chosen: false,
    });
  });

  test("on HRA, or with HRA not installed, the atlas is left alone", () => {
    expect(apartAtlasStep({ ...base, shown: "hra-f", hra: "hra-f", t: 0.5 })).toBeNull();
    expect(apartAtlasStep({ ...base, missing: true, t: 0.5 })).toBeNull();
  });
});

describe("which atlas Take apart is missing", () => {
  const ALL = { bodyparts3d: true, "hra-f": true, "hra-m": true } as const;

  test("both atlases installed, or the status not answered yet: none", () => {
    expect(takeApartMissing(ALL, "hra-m")).toBeNull();
    expect(takeApartMissing(null, "hra-m")).toBeNull();
    // The other sex's atlas is not needed.
    expect(takeApartMissing({ ...ALL, "hra-f": false }, "hra-m")).toBeNull();
  });

  test("BodyParts3D not installed: named for both bodies", () => {
    expect(takeApartMissing({ ...ALL, bodyparts3d: false }, "hra-m")).toBe("bodyparts3d");
    expect(takeApartMissing({ ...ALL, bodyparts3d: false }, "hra-f")).toBe("bodyparts3d");
  });

  test("this body's HRA atlas not installed: named first", () => {
    expect(takeApartMissing({ ...ALL, "hra-m": false }, "hra-m")).toBe("hra");
  });
});
