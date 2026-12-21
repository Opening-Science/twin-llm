import { describe, expect, test } from "bun:test";
import { strToU8, zipSync } from "fflate";

import {
  ExportReadError,
  exportFitsSubject,
  isGlb,
  measurementSetsOf,
  pairExportFiles,
  readExportZip,
} from "./bodyloop-export";

/** A synthetic export zip laid out as the scanner writes one; no real person. */
const PERSON = {
  proband_id: 7,
  name_given: "Synthetic",
  name_family: "Person",
  date_of_birth: "1990-01-01",
  address: "1 Example Street",
  contact: "synthetic@example.org",
  upload_credentials: "synthetic-secret",
};
const exportZip = (files: Record<string, unknown> = {}) =>
  zipSync({
    measurements: {
      "viatar.json": strToU8(
        JSON.stringify({
          viatar_id: 4242,
          proband_id: 7,
          key_external: "synthetic-key",
          note: "synthetic note",
          meta: {
            crtime: "2026-12-01T09:00:00Z",
            mtime: "2026-12-01T09:05:00Z",
            info: {},
          },
        }),
      ),
      "proband.json": strToU8(JSON.stringify(PERSON)),
      "measurements.json": strToU8(
        JSON.stringify({
          heights: [{ label: "Body height", path: "h/body", height: 1.75, details: {} }],
          crosssections: [
            {
              label: "Waist",
              path: "c/waist",
              areas: [],
              circumferences: [0.8],
              details: {},
            },
          ],
          properties: [{ label: "Volume", path: "p/volume", value: 0.07 }],
          angles: [],
          distances: [],
          axes: [],
        }),
      ),
      ...Object.fromEntries(
        Object.entries(files).map(([name, value]) => [
          name,
          strToU8(JSON.stringify(value)),
        ]),
      ),
    },
  });

describe("reading a BodyLoop export zip", () => {
  test("keeps the scan's ids and time and the measurement sets, nothing else", () => {
    const { scan, measurements } = readExportZip(exportZip());
    expect(scan).toEqual({
      viatar_id: 4242,
      proband_id: 7,
      crtime: "2026-12-01T09:00:00Z",
    });
    expect(Object.keys(measurements).sort()).toEqual(
      ["angles", "axes", "crosssections", "distances", "heights", "properties"].sort(),
    );
  });

  test("never returns any of the person's record", () => {
    const read = JSON.stringify(readExportZip(exportZip()));
    for (const value of Object.values(PERSON).filter((one) => typeof one === "string"))
      expect(read).not.toContain(value);
    expect(read).not.toContain("synthetic-key");
    expect(read).not.toContain("synthetic note");
  });

  test("a person's record named like a measurement file is still not read", () => {
    const read = JSON.stringify(
      readExportZip(exportZip({ "proband_measurements.json": PERSON })),
    );
    expect(read).not.toContain("Synthetic");
  });

  test("an export without a scan record or measurements, or not a zip, is refused", () => {
    const noScan = zipSync({ m: { "measurements.json": strToU8('{"heights":[]}') } });
    expect(() => readExportZip(noScan)).toThrow(ExportReadError);
    const noSets = zipSync({
      m: { "viatar.json": strToU8('{"viatar_id":1,"proband_id":2}') },
    });
    expect(() => readExportZip(noSets)).toThrow(ExportReadError);
    expect(() => readExportZip(strToU8("not a zip"))).toThrow(ExportReadError);
  });

  test("measurement sets take the names a snapshot stores them by", () => {
    const { measurements } = readExportZip(exportZip());
    const sets = measurementSetsOf(measurements);
    expect(Object.keys(sets).sort()).toEqual(
      ["angle", "axis", "cross_section", "distance", "height", "properties"].sort(),
    );
    expect(sets.height).toEqual(measurements.heights);
  });
});

describe("pairing export files", () => {
  const file = (name: string) => ({ name });

  test("each zip goes with the mesh of the same name; strays are listed", () => {
    const { pairs, unpaired } = pairExportFiles([
      file("02_Scan.glb"),
      file("01_Scan.zip"),
      file("01_Scan.glb"),
      file("02_Scan.zip"),
      file("03_Scan.zip"),
      file("notes.glb"),
    ]);
    expect(pairs.map(({ zip, glb }) => [zip.name, glb.name])).toEqual([
      ["01_Scan.zip", "01_Scan.glb"],
      ["02_Scan.zip", "02_Scan.glb"],
    ]);
    expect(unpaired.map(({ name }) => name)).toEqual(["03_Scan.zip", "notes.glb"]);
  });
});

test("a GLB is recognised by its header", () => {
  const glb = new Uint8Array(12);
  glb.set(strToU8("glTF"));
  expect(isGlb(glb)).toBe(true);
  expect(isGlb(strToU8("PK\u0003\u0004 not a glb"))).toBe(false);
});

test("an export fits a subject with its scanner key, or one with no key", () => {
  expect(exportFitsSubject(7, 7)).toBe(true);
  expect(exportFitsSubject(7, 8)).toBe(false);
  expect(exportFitsSubject(null, 8)).toBe(true);
  expect(exportFitsSubject(7, null)).toBe(false);
});
