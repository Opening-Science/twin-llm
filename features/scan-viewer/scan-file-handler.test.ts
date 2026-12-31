import { describe, expect, test } from "bun:test";

import { createScanFileHandler } from "./scan-file-handler";
import type { ScanFile } from "./scan-store";

const bytes = new TextEncoder().encode("made-up");
const sha = "a".repeat(64);

const handler = (result: ScanFile, seen: string[] = [], off = false) =>
  createScanFileHandler({
    switchedOff: async () => off,
    readScanFile: async (id, path) => {
      seen.push(`${id}:${path}`);
      return result;
    },
  });

const call = (h: ReturnType<typeof handler>, file: string[], headers: HeadersInit = {}) =>
  h(new Request("http://localhost/api/scans/phantom-1/x", { headers }), {
    params: Promise.resolve({ id: "phantom-1", file }),
  });

describe("GET /api/scans/<id>/<file>", () => {
  test("serves a checked slice as WebP with its checksum as the ETag", async () => {
    const seen: string[] = [];
    const response = await call(handler({ state: "ok", bytes, sha256: sha }, seen), [
      "axial",
      "001.webp",
    ]);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/webp");
    expect(response.headers.get("etag")).toBe(`"${sha}"`);
    expect(seen).toEqual(["phantom-1:axial/001.webp"]);
  });

  test("answers 304 when the browser holds the same file", async () => {
    const response = await call(
      handler({ state: "ok", bytes, sha256: sha }),
      ["outlines.json"],
      {
        "if-none-match": `"${sha}"`,
      },
    );
    expect(response.status).toBe(304);
  });

  test("while CT scans are off, 403 with the reason and no file read, cached or not", async () => {
    const seen: string[] = [];
    const off = handler({ state: "ok", bytes, sha256: sha }, seen, true);
    const cached: HeadersInit = { "if-none-match": `"${sha}"` };
    for (const headers of [undefined, cached]) {
      const response = await call(off, ["axial", "001.webp"], headers);
      expect(response.status).toBe(403);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toMatchObject({
        reason: "switched-off",
        source: "ct-scans",
      });
    }
    expect(seen).toEqual([]);
  });

  test("409 for a checksum mismatch, 404 for anything not listed", async () => {
    expect(
      (await call(handler({ state: "mismatch" }), ["axial", "001.webp"])).status,
    ).toBe(409);
    const missing = await call(handler({ state: "not-found" }), ["x.webp"]);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
  });
});
