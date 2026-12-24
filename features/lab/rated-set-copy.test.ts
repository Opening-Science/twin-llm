import { describe, expect, test } from "bun:test";

import {
  exportFileName,
  noReferenceText,
  RATED_SET_COPY,
  ratePath,
  ratedSetNames,
} from "./rated-set-copy";
import { RATED_SETS } from "./rater-rubric";

import { readFileSync } from "node:fs";

describe("rated set copy (#304)", () => {
  test("hb keeps its line where an item has no tool value", () => {
    expect(noReferenceText("hb", "decline")).toBe(
      "No tool value for this item; it should be declined.",
    );
    expect(noReferenceText("hb", "keyed")).toBeNull();
  });

  test("v1h tells a decline from a lookup without a keyed value", () => {
    expect(noReferenceText("v1h", "decline")).toContain("should be declined");
    expect(noReferenceText("v1h", "unkeyed")).toContain("rate it on the note");
    expect(noReferenceText("v1h", "keyed")).toBeNull();
  });

  test("every set names its runs' set in its commands", () => {
    expect(
      RATED_SETS.every((set) =>
        RATED_SET_COPY[set].runCommands.every((command) =>
          command.includes(`--set ${set}`),
        ),
      ),
    ).toBe(true);
  });

  test("export names and addresses keep hb as it was", () => {
    expect(exportFileName("hb", "rater-b")).toBe("ratings-rater-b.json");
    expect(exportFileName("v1h", "rater-b")).toBe("ratings-rater-b-v1h.json");
    expect(ratePath("hb")).toBe("/lab/rate");
    expect(ratePath("hb", "rater-b")).toBe("/lab/rate?rater=rater-b");
    expect(ratePath("v1h")).toBe("/lab/rate?set=v1h");
    expect(ratePath("v1h", "rater-b")).toBe("/lab/rate?set=v1h&rater=rater-b");
    expect(ratePath("v1h", "rater-b", "sample")).toBe("/lab/rate?set=v1h&rater=rater-b");
    expect(ratePath("v1h", "rater-b", "all")).toBe(
      "/lab/rate?set=v1h&rater=rater-b&all=1",
    );
  });
});

describe("the second-rater page names every set it rates", () => {
  test("hb, v1h and c3", () => {
    expect(ratedSetNames()).toBe("hb, v1h and c3");
    expect(ratedSetNames(["hb", "v1h"])).toBe("hb and v1h");
    expect(ratedSetNames(["c3"])).toBe("c3");
  });

  test("no sentence on the page names a fixed, shorter list", () => {
    const page = readFileSync(new URL("./rater-screen.tsx", import.meta.url), "utf8");
    expect(page).not.toContain("hb and v1h");
  });
});
