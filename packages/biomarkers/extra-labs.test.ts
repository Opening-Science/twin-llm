import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { systemForGroup } from "@/packages/anatomy/hra-groups";
import { COHORT_MEASURE_NAMES } from "@/packages/warehouse/cohort-measure-names";

import { biomarkerByLoinc } from "./catalogue";
import {
  EXTRA_LAB_LOINCS,
  EXTRA_LAB_SETS,
  EXTRA_LABS,
  extraLabByLoinc,
  extraLabRowIdsOf,
} from "./extra-labs";
import { ORGAN_MAP } from "./organ-map";
import { parsePopulation } from "./population";
import { NO_SINGLE_LOCATION, regionsAnatomy, type MarkerAnatomy } from "./region-anatomy";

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
      blood: ["3094-0 mg/dL", "6299-2 mg/dL", "38483-4 mg/dL"],
      urine: ["14959-1 mg/g", "5804-0 mg/dL"],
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

  test("a row lights the kidney through Anchor's own region table, or nothing", () => {
    const kidney: MarkerAnatomy = {
      targets: [{ hraGroups: ["kidney", "renalpelvis"], bodyParts3dSystem: "endocrine" }],
    };
    const nothing: MarkerAnatomy = { targets: [], note: NO_SINGLE_LOCATION };
    expect(
      Object.fromEntries(
        EXTRA_LABS.map((lab) => [lab.loincCode, regionsAnatomy(lab.regionIds)]),
      ),
    ).toEqual({
      "33914-3": kidney,
      "3094-0": kidney,
      "6299-2": kidney,
      // As open-twin D12 has it for Anchor's creatinine.
      "38483-4": nothing,
      "14959-1": kidney,
      "5804-0": kidney,
    });
  });

  test("every row names an organ the atlas groups know, and the kidney's page lists them all", () => {
    expect(EXTRA_LABS.filter((lab) => systemForGroup(lab.organ) === null)).toEqual([]);
    expect(extraLabRowIdsOf(["kidney", "renalpelvis"])).toEqual([
      "lab:33914-3",
      "lab:3094-0",
      "lab:6299-2",
      "lab:38483-4",
      "lab:14959-1",
      "lab:5804-0",
    ]);
    expect(extraLabRowIdsOf(["liver"])).toEqual([]);
    // Creatinine sits with the kidney in both tables.
    expect(ORGAN_MAP.find((entry) => entry.loinc === "2160-0")?.organ).toBe("kidney");
    expect(extraLabByLoinc("38483-4")?.organ).toBe("kidney");
  });

  test("one value has a published range: sourced, in the code's unit, for any adult", () => {
    const ranged = EXTRA_LABS.filter((lab) => lab.interval);
    expect(
      ranged.map((lab) => [lab.loincCode, lab.interval?.low, lab.interval?.high]),
    ).toEqual([["14959-1", null, 30]]);
    for (const { interval, unitUcum } of ranged) {
      expect(interval?.unitUcum).toBe(unitUcum);
      expect(interval?.issuer).toBe("IMD Labor Berlin-Potsdam");
      expect(interval?.sourceUrl).toStartWith("https://www.imd-berlin.de/");
      expect(interval?.retrievedAt).toBe("2026-12-29");
      // The row is built without a person's sex, age or timing, so the range may ask for none.
      expect(parsePopulation(interval!.population)).toEqual({
        sex: null,
        age: null,
        qualifier: null,
      });
    }
  });

  test("a row is found by its code, and Anchor's own creatinine is not here", () => {
    expect(extraLabByLoinc("33914-3")?.set).toBe("filtration");
    expect(extraLabByLoinc("2160-0")).toBeNull();
  });
});
