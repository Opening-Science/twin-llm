import { describe, expect, test } from "bun:test";
import { isValidUcum } from "@open-twin/fhir-r4";

import { anchorLayer } from "@/packages/biomarkers/anchor-layer";

import {
  ANCHOR_OBSERVATION_MAP,
  anchorForObservation,
  CLINICIAN_REVIEWED,
  type MappingStatus,
} from "./anchor-observation-map";
import { isLoincCode } from "./loinc-code";
import { MEASURES } from "./wearable-measure-codes";

const idsWith = (status: MappingStatus): readonly string[] =>
  ANCHOR_OBSERVATION_MAP.filter((row) => row.status === status).map((row) => row.biomarkerId);

const rowFor = (biomarkerId: string) =>
  ANCHOR_OBSERVATION_MAP.find((row) => row.biomarkerId === biomarkerId)!;

const matchable = ANCHOR_OBSERVATION_MAP.filter((row) => row.status !== "blocked");

// Pinned so a marker cannot move between groups unseen after a
// `LAB_TEST_NAMES` edit or an Anchor bump.
const BLOCKED = ["BM-060", "BM-186", "BM-405"];
const MAPPED = [
  "BM-063", "BM-072", "BM-077", "BM-078", "BM-079", "BM-087", "BM-107", "BM-111",
  "BM-114", "BM-115", "BM-123", "BM-125", "BM-128", "BM-130", "BM-132", "BM-136",
  "BM-139", "BM-140", "BM-156", "BM-177", "BM-200", "BM-258", "BM-286", "BM-315",
  "BM-346", "BM-358", "BM-383", "BM-386", "BM-394", "BM-401", "BM-423", "BM-424",
  "BM-425", "BM-426", "BM-427", "BM-428", "BM-429", "BM-430", "BM-436",
];
const TO_MAP = [
  "BM-001", "BM-014", "BM-057", "BM-064", "BM-119", "BM-154", "BM-176", "BM-190",
  "BM-197", "BM-299", "BM-311", "BM-312", "BM-341", "BM-392", "BM-393", "BM-395",
  "BM-397", "BM-398", "BM-404", "BM-411", "BM-431", "BM-432", "BM-433", "BM-434",
  "BM-435",
];

describe("Anchor observation map (#1013, first step)", () => {
  test("one row per Anchor biomarker, every code Anchor's own", () => {
    expect(ANCHOR_OBSERVATION_MAP).toHaveLength(anchorLayer.biomarkers.length);
    for (const row of ANCHOR_OBSERVATION_MAP) {
      const marker = anchorLayer.biomarkers.find((one) => one.id === row.biomarkerId)!;
      expect(row.loinc).toBe(marker.loincCode);
      expect(row.unitUcum).toBe(marker.unitUcum);
    }
  });

  test("every matchable code is a well-formed LOINC code and every unit valid UCUM", () => {
    expect(matchable).toHaveLength(64);
    for (const row of matchable) {
      expect(isLoincCode(row.loinc)).toBe(true);
      expect(isValidUcum(row.unitUcum)).toBe(true);
    }
  });

  test("no code is mapped twice", () => {
    const codes = matchable.map((row) => row.loinc);
    expect(new Set(codes).size).toBe(codes.length);
  });

  test("exact ids per status: 3 blocked, 39 mapped by lab name, 25 to map", () => {
    expect(idsWith("blocked")).toEqual(BLOCKED);
    expect(idsWith("mapped")).toEqual(MAPPED);
    expect(idsWith("to map")).toEqual(TO_MAP);
  });

  test("no wearable measure is mistaken for an Anchor biomarker", () => {
    for (const measure of Object.values(MEASURES)) {
      expect(anchorForObservation(measure.code, measure.unit)).toBeNull();
    }
  });

  test("an observation maps by code and a fitting unit, never by guess", () => {
    const ferritin = rowFor("BM-107");
    expect(ferritin.loinc).toBe("2276-4");
    expect(anchorForObservation("2276-4", ferritin.unitUcum)).toBe("BM-107");
    expect(anchorForObservation("2276-4", "mmol/L")).toBeNull();
    expect(anchorForObservation(null, ferritin.unitUcum)).toBeNull();
  });

  test("a to-map marker matches on its exact code and unit, as the Biomarkers tab reads it", () => {
    expect(rowFor("BM-190").status).toBe("to map");
    expect(anchorForObservation("2089-1", "mg/dL")).toBe("BM-190");
    expect(anchorForObservation("2089-1", "mmol/L")).toBeNull();
    for (const row of matchable) {
      expect(anchorForObservation(row.loinc, row.unitUcum)).toBe(row.biomarkerId);
    }
  });

  test("a blocked marker never matches, even on Anchor's own code and unit", () => {
    for (const id of BLOCKED) {
      const row = rowFor(id);
      expect(anchorForObservation(row.loinc, row.unitUcum)).toBeNull();
    }
  });

  test("not reviewed yet, so not for interpretation", () => {
    expect(CLINICIAN_REVIEWED).toBe(false);
  });
});
