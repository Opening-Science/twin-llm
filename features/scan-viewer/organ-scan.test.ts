import { describe, expect, test } from "bun:test";

import { parseManifest } from "./manifest";
import { organScan, type OrganScanPorts } from "./organ-scan";
import { PHANTOM_ID, phantomManifest } from "./phantom";

const manifest = (() => {
  const parsed = parseManifest(phantomManifest());
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.manifest;
})();

const LIVER = { key: "liver", side: null } as const;

/** The scan folder with the phantom in it, and what was read from it. */
const folder = (off: boolean) => {
  const read: string[] = [];
  const ports: OrganScanPorts = {
    off: async () => off,
    list: async () => {
      read.push("list");
      return { state: "ready", scans: [{ ok: true, id: PHANTOM_ID, manifest }] };
    },
    outlines: async (id) => {
      read.push(id);
      return {
        axial: {
          "1": {
            liver: [
              [
                [0, 0],
                [4, 0],
                [4, 4],
              ],
            ],
          },
        },
      };
    },
  };
  return { read, ports };
};

describe("the open scan for an organ's page", () => {
  test("reads nothing while the CT scans switch is off", async () => {
    const { read, ports } = folder(true);
    expect(await organScan(LIVER, ports)).toBe(null);
    expect(read).toEqual([]);
  });

  test("is the scan that shows the organ", async () => {
    const { read, ports } = folder(false);
    expect((await organScan(LIVER, ports))?.manifest.id).toBe(PHANTOM_ID);
    expect(read).toEqual(["list", PHANTOM_ID]);
  });

  test("reads no outlines of a scan that does not name the organ", async () => {
    const { read, ports } = folder(false);
    expect(await organScan({ key: "brain", side: null }, ports)).toBe(null);
    expect(read).toEqual(["list"]);
  });

  test("no folder, or outlines that cannot be read, is no scan", async () => {
    const { ports } = folder(false);
    const missing = { ...ports, list: async () => ({ state: "missing" }) as const };
    expect(await organScan(LIVER, missing)).toBe(null);
    expect(await organScan(LIVER, { ...ports, outlines: async () => null })).toBe(null);
  });
});
