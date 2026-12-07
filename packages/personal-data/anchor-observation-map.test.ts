import { describe, expect, test } from "bun:test";
import { isValidUcum } from "@open-twin/fhir-r4";

import { anchorLayer } from "@/packages/biomarkers/anchor-layer";

import {
  ANCHOR_OBSERVATION_MAP,
  anchorForObservation,
  CLINICIAN_REVIEWED,
} from "./anchor-observation-map";
import { LAB_TEST_NAMES } from "./lab-test-names";
import { isLoincCode } from "./loinc-code";
import { MEASURES } from "./wearable-measure-codes";

const mapped = ANCHOR_OBSERVATION_MAP.filter((row) => row.status === "mapped");

describe("Anchor observation map (#1013, first step)", () => {
  test("one row per Anchor biomarker, every code Anchor's own", () => {
    expect(ANCHOR_OBSERVATION_MAP).toHaveLength(anchorLayer.biomarkers.length);
    for (const row of ANCHOR_OBSERVATION_MAP) {
      const marker = anchorLayer.biomarkers.find((one) => one.id === row.biomarkerId)!;
      expect(row.loinc).toBe(marker.loincCode);
      expect(row.unitUcum).toBe(marker.unitUcum);
    }
  });

  test("every mapped code is a well-formed LOINC code and every unit valid UCUM", () => {
    expect(mapped.length).toBeGreaterThan(0);
    for (const row of mapped) {
      expect(isLoincCode(row.loinc)).toBe(true);
      expect(isValidUcum(row.unitUcum)).toBe(true);
    }
  });

  test("no code is mapped twice", () => {
    const codes = mapped.map((row) => row.loinc);
    expect(new Set(codes).size).toBe(codes.length);
  });

  test("mapped means the repo already reads it; blocked markers never map", () => {
    for (const row of ANCHOR_OBSERVATION_MAP) {
      const marker = anchorLayer.biomarkers.find((one) => one.id === row.biomarkerId)!;
      if (marker.blocked) expect(row.status).toBe("blocked");
      else expect(row.status).toBe(LAB_TEST_NAMES[row.biomarkerId] ? "mapped" : "to map");
    }
  });

  test("no wearable measure is mistaken for an Anchor biomarker", () => {
    for (const measure of Object.values(MEASURES)) {
      expect(anchorForObservation(measure.code, measure.unit)).toBeNull();
    }
  });

  test("an observation maps by code and a fitting unit, never by guess", () => {
    const ferritin = mapped.find((row) => row.biomarkerId === "BM-107")!;
    expect(anchorForObservation(ferritin.loinc, ferritin.unitUcum)).toBe("BM-107");
    expect(anchorForObservation(ferritin.loinc, "mmol/L")).toBeNull();
    expect(anchorForObservation(null, ferritin.unitUcum)).toBeNull();
    const toMap = ANCHOR_OBSERVATION_MAP.find((row) => row.status === "to map")!;
    expect(anchorForObservation(toMap.loinc, toMap.unitUcum)).toBeNull();
  });

  test("not reviewed yet, so not for interpretation", () => {
    expect(CLINICIAN_REVIEWED).toBe(false);
  });
});
