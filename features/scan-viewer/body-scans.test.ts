import { describe, expect, test } from "bun:test";

import { scansForBody } from "./body-scans";
import { OUTLINES_FILE, parseManifest } from "./manifest";
import { phantomManifest } from "./phantom";

const manifest = (() => {
  const parsed = parseManifest(phantomManifest());
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.manifest;
})();

describe("the scans Body shows as slices", () => {
  test("with the CT scans switch off there are none, and no scan folder is read", async () => {
    let read = 0;
    const list = async () => {
      read += 1;
      return { state: "ready", scans: [] } as const;
    };
    expect(await scansForBody({ off: async () => true, list })).toEqual([]);
    expect(read).toBe(0);
    await scansForBody({ off: async () => false, list });
    expect(read).toBe(1);
  });

  test("with it on, the readable ones, with the outlines' entry alone", async () => {
    const scans = [
      { ok: true, id: manifest.id, manifest },
      { ok: false, id: "broken", reason: "unreadable" },
    ] as const;
    const shown = await scansForBody({
      off: async () => false,
      list: async () => ({ state: "ready", scans }) as never,
    });
    expect(shown.map((scan) => scan.id)).toEqual([manifest.id]);
    expect(Object.keys(shown[0]?.files ?? {})).toEqual([OUTLINES_FILE]);
  });
});
