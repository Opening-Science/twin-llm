import { describe, expect, test } from "bun:test";

import { NOTHING_SHOWN, twinShown } from "./twin-shown";

const TWIN = { body: "ready", bake: "static", atlas: "hra-m", sweep: "body" } as const;

describe("what the twin draws, for its credits (#1283)", () => {
  test("the body alone, though the atlas has loaded behind it", () => {
    expect(twinShown(TWIN)).toEqual({ body: "static", organs: null });
  });

  test("both while one gives way to the other, then the organs alone", () => {
    expect(twinShown({ ...TWIN, sweep: "both" })).toEqual({
      body: "static",
      organs: "hra-m",
    });
    expect(twinShown({ ...TWIN, sweep: "organs" })).toEqual({
      body: null,
      organs: "hra-m",
    });
  });

  test("a body still loading or failed credits nothing", () => {
    for (const body of ["loading", "failed"] as const) {
      expect(twinShown({ ...TWIN, body, sweep: "organs" })).toEqual(NOTHING_SHOWN);
      expect(twinShown({ ...TWIN, body })).toEqual(NOTHING_SHOWN);
    }
  });

  test("the walking body is the rigged bake, and a person's scan is no demo body", () => {
    expect(twinShown({ ...TWIN, bake: "rigged" }).body).toBe("rigged");
    expect(twinShown({ ...TWIN, bake: null, atlas: null })).toEqual(NOTHING_SHOWN);
  });
});
