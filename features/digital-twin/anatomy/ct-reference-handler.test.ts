import { describe, expect, test } from "bun:test";

import { S0859_PIN } from "@/packages/anatomy/skeletons";

import { createCtReferenceHandler } from "./ct-reference-handler";
import { ctReferenceAvailable, parseCtReferenceStatus } from "./ct-reference";
import { createAnatomyStatusHandler } from "./status-handler";

const request = (headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/anatomy/reference?v=x", { headers });

describe("GET /api/anatomy/reference: the pinned s0859 build, unplaced", () => {
  test("serves the bytes as a GLB, cached for good under the pin", async () => {
    const GET = createCtReferenceHandler({
      openCtReference: async () => new Uint8Array([1, 2, 3]),
      statCtReference: async () => true,
    });
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("model/gltf-binary");
    expect(response.headers.get("cache-control")).toContain("immutable");
    expect(response.headers.get("etag")).toBe(`"${S0859_PIN.sha256}"`);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });

  test("a browser holding the pin gets a 304 without the file being read", async () => {
    let reads = 0;
    const GET = createCtReferenceHandler({
      openCtReference: async () => {
        reads += 1;
        return new Uint8Array([1]);
      },
      statCtReference: async () => true,
    });
    const response = await GET(request({ "if-none-match": `"${S0859_PIN.sha256}"` }));
    expect(response.status).toBe(304);
    expect(reads).toBe(0);
  });

  test("a held pin whose build is gone gets a 404, not a 304", async () => {
    const GET = createCtReferenceHandler({
      openCtReference: async () => null,
      statCtReference: async () => false,
    });
    const response = await GET(request({ "if-none-match": `"${S0859_PIN.sha256}"` }));
    expect(response.status).toBe(404);
  });

  test("missing, or not the pinned build: 404, not cached", async () => {
    const GET = createCtReferenceHandler({
      openCtReference: async () => null,
      statCtReference: async () => false,
    });
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await response.json()).installed).toBe(false);
  });
});

describe("the CT reference in /api/anatomy/status", () => {
  test("says whether the pinned build is here", async () => {
    const here = createAnatomyStatusHandler({
      statAtlas: async () => true,
      statCtReference: async () => true,
    });
    const gone = createAnatomyStatusHandler({ statAtlas: async () => true });
    expect(parseCtReferenceStatus(await (await here()).json())).toBe(true);
    expect(parseCtReferenceStatus(await (await gone()).json())).toBe(false);
  });

  test("an older or odd status counts as not here", () => {
    expect(parseCtReferenceStatus(null)).toBe(false);
    expect(parseCtReferenceStatus({ ctReference: "yes" })).toBe(false);
  });

  test("only the female demo body gets the view, and only with the build", () => {
    expect(ctReferenceAvailable({ demo: true, sex: "female", installed: true })).toBe(
      true,
    );
    expect(ctReferenceAvailable({ demo: true, sex: "male", installed: true })).toBe(
      false,
    );
    expect(ctReferenceAvailable({ demo: false, sex: null, installed: true })).toBe(false);
    expect(ctReferenceAvailable({ demo: true, sex: "female", installed: false })).toBe(
      false,
    );
  });
});
