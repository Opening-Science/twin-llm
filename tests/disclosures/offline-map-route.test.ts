import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import { GET } from "@/app/api/maps/[...path]/route";

/**
 * The offline street map's file route (docs/offline-map.md) serves only what
 * is in data/maps and MapLibre's own worker script: never a file outside it,
 * whatever the path says.
 */

const get = (parts: readonly string[], range?: string) =>
  GET(
    new Request("http://localhost/api/maps/x", {
      headers: range === undefined ? {} : { range },
    }),
    { params: Promise.resolve({ path: [...parts] }) },
  );

describe("the offline map's files", () => {
  test("a path out of data/maps is not found, however it is written", async () => {
    for (const parts of [
      ["..", "..", "package.json"],
      ["..%2F..%2Fpackage.json"],
      ["%2E%2E", "%2E%2E", ".env.local"],
      ["/etc/passwd.json"],
      ["fonts", "..", "..", "..", "NOTICE.json"],
    ]) {
      expect((await get(parts)).status).toBe(404);
    }
  });

  test("a file type the map does not use is not found", async () => {
    expect((await get(["zurich.txt"])).status).toBe(404);
    expect((await get(["lib", "other.mjs"])).status).toBe(404);
  });

  test("MapLibre's worker comes from its own package", async () => {
    const response = await get(["lib", "maplibre-gl-worker.mjs"]);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/javascript");
  });

  test.skipIf(!existsSync(join(process.cwd(), "data", "maps", "zurich.pmtiles")))(
    "the extract is read in the byte range asked for",
    async () => {
      const response = await get(["zurich.pmtiles"], "bytes=0-6");
      expect(response.status).toBe(206);
      expect(new TextDecoder().decode(await response.arrayBuffer())).toBe("PMTiles");
      expect((await get(["zurich.pmtiles"], "bytes=9-3")).status).toBe(416);
    },
  );
});
