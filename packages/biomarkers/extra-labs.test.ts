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
import { rangeChoiceOf } from "./range-choice";
import {
  NO_SINGLE_LOCATION,
  REGION_ANATOMY,
  regionsAnatomy,
  type MarkerAnatomy,
} from "./region-anatomy";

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
      liver: ["6768-6 U/L", "1975-2 mg/dL", "1751-7 g/dL"],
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

  test("a row lights its organ through Anchor's own region table, or nothing", () => {
    const kidney: MarkerAnatomy = {
      targets: [{ hraGroups: ["kidney", "renalpelvis"], bodyParts3dSystem: "endocrine" }],
    };
    const nothing: MarkerAnatomy = { targets: [], note: NO_SINGLE_LOCATION };
    const liver = {
      hraGroups: ["liver", "liverducts", "ductsliver"],
      bodyParts3dSystem: "metabolic",
    } as const;
    const biliary = {
      hraGroups: ["gallbladder", "gallbladderducts", "ductsgallbladder"],
      bodyParts3dSystem: "metabolic",
    } as const;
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
      // Alkaline phosphatase comes from bone too.
      "6768-6": { targets: [liver, biliary, REGION_ANATOMY.bone.target!] },
      "1975-2": { targets: [liver, biliary] },
      "1751-7": { targets: [liver] },
    });
  });

  test("every row names an organ the atlas groups know, and that organ's page lists it", () => {
    expect(EXTRA_LABS.filter((lab) => systemForGroup(lab.organ) === null)).toEqual([]);
    expect(extraLabRowIdsOf(["kidney", "renalpelvis"])).toEqual([
      "lab:33914-3",
      "lab:3094-0",
      "lab:6299-2",
      "lab:38483-4",
      "lab:14959-1",
      "lab:5804-0",
    ]);
    expect(extraLabRowIdsOf(["liver", "liverducts", "ductsliver"])).toEqual([
      "lab:6768-6",
      "lab:1975-2",
      "lab:1751-7",
    ]);
    // The bile ducts and bone light, but this table files each value under one organ.
    expect(extraLabRowIdsOf(["gallbladder"])).toEqual([]);
    // Creatinine sits with the kidney in both tables.
    expect(ORGAN_MAP.find((entry) => entry.loinc === "2160-0")?.organ).toBe("kidney");
    expect(extraLabByLoinc("38483-4")?.organ).toBe("kidney");
  });

  test("three values have published ranges: sourced, in the code's unit, for adults", () => {
    const intervals = EXTRA_LABS.flatMap((lab) =>
      (lab.intervals ?? []).map((interval) => ({ lab, interval })),
    );
    expect(
      intervals.map(({ interval }) => [
        interval.id,
        interval.low,
        interval.high,
        interval.referenceRangeText,
      ]),
    ).toEqual([
      ["lab:14959-1:general_adult", null, 30, "< 30"],
      ["lab:6768-6:age_>18J_male", 40.2, 130, "40,2 - 130"],
      ["lab:6768-6:age_>18J_female", 55, 105, "55 - 105"],
      ["lab:1975-2:general_adult", 0.12, 1.23, "0,12 - 1,23"],
    ]);
    for (const { lab, interval } of intervals) {
      expect(interval.biomarkerId).toBe(`lab:${lab.loincCode}`);
      expect(interval.unitUcum).toBe(lab.unitUcum);
      expect(interval.issuer).toBe("IMD Labor Berlin-Potsdam");
      expect(interval.sourceUrl).toStartWith("https://www.imd-berlin.de/");
      expect(interval.retrievedAt).toBe("2026-12-29");
      expect(parsePopulation(interval.population)).not.toBeNull();
    }
  });

  test("alkaline phosphatase's range needs sex and an adult age, never sex alone", () => {
    const ranges = extraLabByLoinc("6768-6")?.intervals ?? [];
    expect(rangeChoiceOf(ranges)).toEqual({ kind: "depends", on: ["sex", "age"] });
    expect(rangeChoiceOf(ranges, { sex: "male" })).toEqual({
      kind: "depends",
      on: ["age"],
    });
    // The cohort has a 17-year-old: the adults' range is not his.
    expect(rangeChoiceOf(ranges, { sex: "male", ageYears: 17 }).kind).toBe("depends");
    expect(rangeChoiceOf(ranges, { sex: "male", ageYears: 40 })).toEqual({
      kind: "range",
      interval: ranges[0]!,
    });
    expect(rangeChoiceOf(ranges, { sex: "female", ageYears: 40 })).toEqual({
      kind: "range",
      interval: ranges[1]!,
    });
    expect(rangeChoiceOf([])).toEqual({ kind: "none" });
  });

  test("a row is found by its code, and Anchor's own creatinine is not here", () => {
    expect(extraLabByLoinc("33914-3")?.set).toBe("filtration");
    expect(extraLabByLoinc("2160-0")).toBeNull();
  });
});
