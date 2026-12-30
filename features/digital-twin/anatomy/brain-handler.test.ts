import { describe, expect, test } from "bun:test";

import { brainApiUrl, BRAINS } from "@/packages/anatomy/brain";

import { BRAIN_NOT_INSTALLED_API } from "./anatomy-copy";
import { createBrainHandler } from "./brain-handler";

const BYTES = new Uint8Array([103, 108, 84, 70, 2, 0, 0, 0]);

describe("GET /api/anatomy/brain/:atlasId", () => {
  test("serves an installed file with its pin, and an uncached 404 when missing", async () => {
    const opened: string[] = [];
    const GET = createBrainHandler({
      openBrain: async (id) => {
        opened.push(id);
        return id === "hra-f" ? BYTES : null;
      },
    });
    const get = (url: string, atlasId: string) =>
      GET(new Request(`http://local${url}`), { params: Promise.resolve({ atlasId }) });

    const ok = await get(brainApiUrl("hra-f"), "hra-f");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(ok.headers.get("etag")).toBe(`"${BRAINS["hra-f"].sha256}"`);
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(BYTES);

    const missing = await get(brainApiUrl("hra-m"), "hra-m");
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    expect(await missing.json()).toEqual({
      error: BRAIN_NOT_INSTALLED_API,
      installed: false,
    });

    const unknown = await get("/api/anatomy/brain/bodyparts3d", "bodyparts3d");
    expect(unknown.status).toBe(404);
    expect(opened).toEqual(["hra-f", "hra-m"]);
  });
});
