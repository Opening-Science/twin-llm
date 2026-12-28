import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { COHORT_MEASURE_NAMES } from "@/packages/warehouse/cohort-measure-names";

import { biomarkerByLoinc } from "./catalogue";
import {
  EXTRA_LAB_LOINCS,
  EXTRA_LAB_SETS,
  EXTRA_LABS,
  extraLabByLoinc,
} from "./extra-labs";
import { regionsAnatomy } from "./region-anatomy";

const cohortCodes = (
  JSON.parse(
    readFileSync(join(import.meta.dir, "../../evaluation/cohort-codes.v1.json"), "utf8"),
  ) as { codes: readonly string[] }
).codes;

describe("lab values outside Anchor", () => {
  test("the codes as added, set by set", () => {
    expect(
      Object.fromEntries(
        EXTRA_LAB_SETS.map((set) => [
          set,
          EXTRA_LABS.filter((lab) => lab.set === set).map(
            (lab) => `${lab.loincCode} ${lab.unitUcum}`,
          ),
        ]),
      ),
    ).toEqual({
      filtration: ["33914-3 mL/min/{1.73_m2}"],
    });
  });

  test("no code twice, and none that Anchor lists", () => {
    expect(new Set(EXTRA_LAB_LOINCS).size).toBe(EXTRA_LAB_LOINCS.length);
    // A pin that brings one of these into Anchor fails here: the row then leaves this table.
    expect(EXTRA_LAB_LOINCS.filter((code) => biomarkerByLoinc(code) !== null)).toEqual(
      [],
    );
  });

  test("every code is one the pinned synthetic cohort holds, with a reader's name", () => {
    expect(EXTRA_LAB_LOINCS.filter((code) => !cohortCodes.includes(code))).toEqual([]);
    expect(EXTRA_LAB_LOINCS.filter((code) => !COHORT_MEASURE_NAMES.has(code))).toEqual(
      [],
    );
  });

  test("every row lights the kidney, through Anchor's own region table", () => {
    for (const lab of EXTRA_LABS) {
      expect(regionsAnatomy(lab.regionIds)).toEqual({
        targets: [
          { hraGroups: ["kidney", "renalpelvis"], bodyParts3dSystem: "endocrine" },
        ],
      });
    }
  });

  test("a row is found by its code, and Anchor's own creatinine is not here", () => {
    expect(extraLabByLoinc("33914-3")?.set).toBe("filtration");
    expect(extraLabByLoinc("2160-0")).toBeNull();
  });
});
