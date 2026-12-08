import { describe, expect, test } from "bun:test";

import {
  DEMO_BODIES,
  demoBodyVersion,
  type DemoBodyId,
} from "@/packages/anatomy/demo-bodies";
import { ATLASES, atlasVersion, type AtlasId } from "@/packages/anatomy/manifest";
import {
  FITTED_ATLAS_IDS,
  FITTED_ATLASES,
  fittedAtlasApiUrl,
  type FittedAtlasId,
} from "@/packages/anatomy/fitted-atlases";
import { RIGGED_BODIES, riggedBodyApiUrl } from "@/packages/anatomy/rigged-bodies";
import { GLUCOSE_EFFECT, glucoseEffectApiUrl } from "@/packages/anatomy/effects";
import { type SkeletonStatus } from "@/packages/anatomy/open-skeleton";

import {
  ANATOMY_NOT_INSTALLED_API,
  EFFECT_NOT_INSTALLED_API,
  FITTED_NOT_INSTALLED_API,
  SKELETON_NOT_CONFIGURED_API,
  SKELETON_NOT_PINNED_API,
  SKELETON_PROBLEM_API,
} from "./anatomy-copy";
import {
  createAnatomyAtlasHandler,
  createAnatomyEffectHandler,
  createDemoBodyHandler,
  createFittedAtlasHandler,
  createRiggedBodyHandler,
} from "./atlas-handler";
import { DEMO_NOT_INSTALLED_API, RIGGED_NOT_INSTALLED_API } from "./demo-copy";
import { servePinnedGlb } from "./pinned-glb-handler";
import { createSkeletonHandler } from "./skeleton-handler";
import { type AnatomyStatus, createAnatomyStatusHandler } from "./status-handler";

const BYTES = new Uint8Array([103, 108, 84, 70, 2, 0, 0, 0]);

describe("GET /api/anatomy/effects/:effectId", () => {
  test("serves the versioned companion with immutable caching and its own pin", async () => {
    const GET = createAnatomyEffectHandler({ openEffect: async () => BYTES });
    const response = await GET(new Request(`http://local${glucoseEffectApiUrl()}`), {
      params: Promise.resolve({ effectId: "glucose-particles" }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("model/gltf-binary");
    expect(response.headers.get("etag")).toBe(`"${GLUCOSE_EFFECT.sha256}"`);
    expect(response.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(BYTES);
  });

  test("unknown effects never open a file; missing assets return an uncached error", async () => {
    const opened: string[] = [];
    const GET = createAnatomyEffectHandler({
      openEffect: async (id) => {
        opened.push(id);
        return null;
      },
    });
    const request = new Request("http://local/api/anatomy/effects/unknown");
    expect(
      (await GET(request, { params: Promise.resolve({ effectId: "../atlas" }) })).status,
    ).toBe(404);
    expect(opened).toEqual([]);
    const missing = await GET(request, {
      params: Promise.resolve({ effectId: "glucose-particles" }),
    });
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    expect(await missing.json()).toEqual({
      error: EFFECT_NOT_INSTALLED_API,
      installed: false,
    });
  });
});

const atlasGet = (installed: readonly AtlasId[]) => {
  const opened: AtlasId[] = [];
  const GET = createAnatomyAtlasHandler({
    openAtlas: async (id) => {
      opened.push(id);
      return installed.includes(id) ? BYTES : null;
    },
  });
  const call = (id: string, query = "", headers: Record<string, string> = {}) =>
    GET(new Request(`http://local/api/anatomy/atlas/${id}${query}`, { headers }), {
      params: Promise.resolve({ atlasId: id }),
    });
  return { call, opened };
};

describe("GET /api/anatomy/atlas/:atlasId", () => {
  test("serves an installed atlas with immutable caching for the pinned version", async () => {
    const { call } = atlasGet(["bodyparts3d"]);
    const res = await call("bodyparts3d", `?v=${atlasVersion("bodyparts3d")}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("model/gltf-binary");
    expect(res.headers.get("content-length")).toBe("8");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("etag")).toBe(`"${ATLASES.bodyparts3d.sha256}"`);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES);
  });

  test("revalidates when the URL carries no or a stale version", async () => {
    const { call } = atlasGet(["hra-f"]);
    expect((await call("hra-f")).headers.get("cache-control")).toBe(
      "public, max-age=0, must-revalidate",
    );
    expect((await call("hra-f", "?v=0000")).headers.get("cache-control")).toBe(
      "public, max-age=0, must-revalidate",
    );
  });

  test("answers 304 for a matching ETag without reading the file", async () => {
    const { call, opened } = atlasGet(["hra-m"]);
    const res = await call("hra-m", "", {
      "if-none-match": `"${ATLASES["hra-m"].sha256}"`,
    });
    expect(res.status).toBe(304);
    expect(opened).toEqual([]);
  });

  test("weak and listed validators also revalidate", async () => {
    const { call, opened } = atlasGet(["hra-m"]);
    const etag = `"${ATLASES["hra-m"].sha256}"`;
    expect((await call("hra-m", "", { "if-none-match": `W/${etag}` })).status).toBe(304);
    expect(
      (await call("hra-m", "", { "if-none-match": `"other", ${etag}` })).status,
    ).toBe(304);
    expect((await call("hra-m", "", { "if-none-match": '"other"' })).status).toBe(200);
    expect(opened).toEqual(["hra-m"]);
  });

  test("a missing atlas is a plain JSON 404", async () => {
    const { call } = atlasGet([]);
    const res = await call("hra-f");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      error: ANATOMY_NOT_INSTALLED_API,
      installed: false,
    });
  });

  test("an unknown id is 404 and never reaches the store", async () => {
    const { call, opened } = atlasGet(["bodyparts3d"]);
    const res = await call("..%2F..%2Fetc%2Fpasswd");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found." });
    expect(opened).toEqual([]);
  });
});

describe("GET /api/anatomy/status", () => {
  test("lists every atlas with its installed state, uncached", async () => {
    const GET = createAnatomyStatusHandler({ statAtlas: async (id) => id !== "hra-m" });
    const res = await GET();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      atlases: [
        { id: "bodyparts3d", installed: true },
        { id: "hra-f", installed: true },
        { id: "hra-m", installed: false },
      ],
      riggedBodies: [
        { id: "anny-adult-m", installed: false },
        { id: "anny-adult-f", installed: false },
      ],
      fittedAtlases: FITTED_ATLAS_IDS.map((id) => ({ id, installed: false })),
      fittedAtlasOn: false,
      skeleton: null,
      skeletonProblem: null,
    });
  });

  test("names the configured skeleton's case and what its build left out", async () => {
    const skeleton = {
      caseId: "s0086",
      scope: "Stage 1, thorax only.",
      attribution: null,
      excluded: [{ label: "clavicula_left", reason: "cut by the scan's edge" }],
      modelled: [],
    };
    const GET = createAnatomyStatusHandler({
      statAtlas: async () => true,
      readSkeleton: async () => ({ skeleton, problem: null }),
    });
    const body = await (await GET()).json();
    expect(body.skeleton).toEqual(skeleton);
    expect(body.skeletonProblem).toBeNull();
  });

  test("a configured skeleton that cannot be shown says why, with no skeleton", async () => {
    const GET = createAnatomyStatusHandler({
      statAtlas: async () => true,
      readSkeleton: async () => ({ skeleton: null, problem: "atlas-missing" }),
    });
    const body = await (await GET()).json();
    expect(body.skeleton).toBeNull();
    expect(body.skeletonProblem).toBe("atlas-missing");
  });

  test("lists the fitted atlases made here and whether the toggle starts on", async () => {
    const GET = createAnatomyStatusHandler({
      statAtlas: async () => true,
      statFittedAtlas: async (id) => id === "anny-adult-f.hra-f",
      fittedAtlasOn: () => true,
    });
    const body = await (await GET()).json();
    expect(body.fittedAtlases).toHaveLength(6);
    expect(
      body.fittedAtlases.filter((row: { installed: boolean }) => row.installed),
    ).toEqual([{ id: "anny-adult-f.hra-f", installed: true }]);
    expect(body.fittedAtlasOn).toBe(true);
  });

  test("lists which demo bodies have a baked rigged variant", async () => {
    const GET = createAnatomyStatusHandler({
      statAtlas: async () => false,
      statRiggedBody: async (id) => id === "anny-adult-f",
    });
    expect((await (await GET()).json()).riggedBodies).toEqual([
      { id: "anny-adult-m", installed: false },
      { id: "anny-adult-f", installed: true },
    ]);
  });
});

const demoGet = (installed: readonly DemoBodyId[]) => {
  const opened: DemoBodyId[] = [];
  const GET = createDemoBodyHandler({
    openDemoBody: async (id) => {
      opened.push(id);
      return installed.includes(id) ? BYTES : null;
    },
  });
  const call = (id: string, query = "", headers: Record<string, string> = {}) =>
    GET(new Request(`http://local/api/anatomy/demo/${id}${query}`, { headers }), {
      params: Promise.resolve({ bodyId: id }),
    });
  return { call, opened };
};

describe("GET /api/anatomy/demo/:bodyId", () => {
  test("serves an installed demo body with immutable caching for the pinned version", async () => {
    const { call } = demoGet(["anny-adult-f"]);
    const res = await call("anny-adult-f", `?v=${demoBodyVersion("anny-adult-f")}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("model/gltf-binary");
    expect(res.headers.get("content-length")).toBe("8");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("etag")).toBe(`"${DEMO_BODIES["anny-adult-f"].sha256}"`);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES);
  });

  test("revalidates without a version and answers 304 without reading the file", async () => {
    const { call, opened } = demoGet(["anny-adult-m"]);
    expect((await call("anny-adult-m")).headers.get("cache-control")).toBe(
      "public, max-age=0, must-revalidate",
    );
    const res = await call("anny-adult-m", "", {
      "if-none-match": `"${DEMO_BODIES["anny-adult-m"].sha256}"`,
    });
    expect(res.status).toBe(304);
    expect(opened).toEqual(["anny-adult-m"]);
  });

  test("a missing demo body is a plain JSON 404 that says how to install it", async () => {
    const { call } = demoGet([]);
    const res = await call("anny-adult-m");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: DEMO_NOT_INSTALLED_API, installed: false });
  });

  test("atlas ids and unknown ids are 404 and never reach the store", async () => {
    const { call, opened } = demoGet(["anny-adult-m"]);
    expect((await call("bodyparts3d")).status).toBe(404);
    const res = await call("..%2F..%2Fetc%2Fpasswd");
    expect(await res.json()).toEqual({ error: "Not found." });
    expect(opened).toEqual([]);
  });
});

describe("GET /api/anatomy/rigged/:bodyId", () => {
  const riggedGet = (installed: readonly DemoBodyId[]) =>
    createRiggedBodyHandler({
      openRiggedBody: async (id) => (installed.includes(id) ? BYTES : null),
    });
  const call = (GET: ReturnType<typeof riggedGet>, id: string, query = "") =>
    GET(new Request(`http://local/api/anatomy/rigged/${id}${query}`), {
      params: Promise.resolve({ bodyId: id }),
    });

  test("serves a baked rigged body under its own pin", async () => {
    const url = riggedBodyApiUrl("anny-adult-m");
    expect(url).toBe(
      `/api/anatomy/rigged/anny-adult-m?v=${RIGGED_BODIES["anny-adult-m"].sha256.slice(0, 16)}`,
    );
    const res = await call(
      riggedGet(["anny-adult-m"]),
      "anny-adult-m",
      url.slice(url.indexOf("?")),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("etag")).toBe(`"${RIGGED_BODIES["anny-adult-m"].sha256}"`);
  });

  test("a body that was not baked is a 404 naming the bake command", async () => {
    const res = await call(riggedGet([]), "anny-adult-f");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: RIGGED_NOT_INSTALLED_API,
      installed: false,
    });
  });
});

describe("GET /api/anatomy/skeleton", () => {
  const PIN = "741253dac16ee1ee1dad59f82ccfd9fb6ae5418dc79d157d3c317440f0ad51b9";
  const ATLAS = {
    caseId: "s0086",
    scope: null,
    attribution: null,
    excluded: [],
    modelled: [],
  } as const;
  /** One fake check, read by both routes, as the real ones share `readSkeletonStatus`. */
  const skeletonGet = (
    status: SkeletonStatus,
    pin: string | null = PIN,
    bytes: Uint8Array<ArrayBuffer> | null = BYTES,
  ) => {
    const opened: string[] = [];
    const readSkeleton = async () => status;
    const GET = createSkeletonHandler({
      readSkeleton,
      skeletonSha256: () => pin,
      openSkeleton: async () => {
        opened.push("skeleton");
        return bytes;
      },
    });
    const STATUS = createAnatomyStatusHandler({
      statAtlas: async () => true,
      readSkeleton,
    });
    const call = (headers: Record<string, string> = {}) =>
      GET(new Request("http://local/api/anatomy/skeleton", { headers }));
    return { call, opened, status: STATUS };
  };
  const shown: SkeletonStatus = { skeleton: ATLAS, problem: null };

  test("serves the pinned GLB with its SHA-256 as the ETag, always revalidated", async () => {
    const res = await skeletonGet(shown).call();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("model/gltf-binary");
    expect(res.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
    expect(res.headers.get("etag")).toBe(`"${PIN}"`);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(BYTES);
  });

  test("answers 304 for the pinned ETag once the shared check passed", async () => {
    const { call, opened } = skeletonGet(shown);
    const res = await call({ "if-none-match": `"${PIN}"` });
    expect(res.status).toBe(304);
    expect(opened).toEqual([]);
  });

  test("the pinned ETag with the file gone is a 404, not the cached copy", async () => {
    const { call, opened } = skeletonGet({ skeleton: null, problem: "file" }, PIN, null);
    const res = await call({ "if-none-match": `"${PIN}"` });
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      error: SKELETON_NOT_PINNED_API,
      problem: "file",
      installed: false,
    });
    expect(opened).toEqual([]);
  });

  test("both routes fail closed for the same reason", async () => {
    const problems = ["pin-missing", "file", "atlas-missing", "atlas-invalid"] as const;
    for (const problem of problems) {
      const { call, opened, status } = skeletonGet({ skeleton: null, problem });
      const glb = await call();
      expect(glb.status).toBe(404);
      expect(await glb.json()).toEqual({
        error: SKELETON_PROBLEM_API[problem],
        problem,
        installed: false,
      });
      expect(opened).toEqual([]);
      const body = (await (await status()).json()) as AnatomyStatus;
      expect(body.skeleton).toBeNull();
      expect(body.skeletonProblem).toBe(problem);
    }
  });

  test("a path without its pin names the missing setting", () => {
    expect(SKELETON_PROBLEM_API["pin-missing"]).toContain("ANATOMY_SKELETON_SHA256");
  });

  test("no skeleton configured is a plain JSON 404 naming the variable", async () => {
    const { call, opened } = skeletonGet({ skeleton: null, problem: null }, null);
    const res = await call();
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      error: SKELETON_NOT_CONFIGURED_API,
      installed: false,
    });
    expect(opened).toEqual([]);
  });
});

describe("servePinnedGlb", () => {
  const ETAG = `"${"a".repeat(64)}"`;
  const pinned = (stillPinned?: () => Promise<boolean>) =>
    servePinnedGlb(
      new Request("http://local/x.glb", { headers: { "if-none-match": ETAG } }),
      {
        sha256: "a".repeat(64),
        version: null,
        open: async () => null,
        notInstalled: "gone",
        stillPinned,
      },
    );

  test("a matching ETag and a missing file is a 404 where the pin is checked", async () => {
    const res = await pinned(async () => false);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "gone", installed: false });
  });

  test("a matching ETag and the file still pinned is a 304", async () => {
    expect((await pinned(async () => true)).status).toBe(304);
  });
});

describe("GET /api/anatomy/fitted/:fittedId", () => {
  const fittedGet = (installed: readonly FittedAtlasId[]) => {
    const opened: FittedAtlasId[] = [];
    const GET = createFittedAtlasHandler({
      openFittedAtlas: async (id) => {
        opened.push(id);
        return installed.includes(id) ? BYTES : null;
      },
    });
    const call = (id: string, query = "") =>
      GET(new Request(`http://local/api/anatomy/fitted/${id}${query}`), {
        params: Promise.resolve({ fittedId: id }),
      });
    return { call, opened };
  };

  test("serves a fitted atlas under its own pin, cached for its version", async () => {
    const pin = FITTED_ATLASES["anny-adult-m"]["hra-m"];
    const url = fittedAtlasApiUrl("anny-adult-m", "hra-m");
    expect(url).toBe(
      `/api/anatomy/fitted/anny-adult-m.hra-m?v=${pin.sha256.slice(0, 16)}`,
    );
    const { call } = fittedGet(["anny-adult-m.hra-m"]);
    const res = await call("anny-adult-m.hra-m", url.slice(url.indexOf("?")));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("model/gltf-binary");
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("etag")).toBe(`"${pin.sha256}"`);
  });

  test("a fitted atlas not made here is a 404 naming the commands", async () => {
    const res = await fittedGet([]).call("anny-adult-f.bodyparts3d");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: FITTED_NOT_INSTALLED_API,
      installed: false,
    });
  });

  test("ids outside the closed list are 404 and never reach the store", async () => {
    const { call, opened } = fittedGet([...FITTED_ATLAS_IDS]);
    for (const id of [
      "hra-m",
      "anny-adult-m",
      "anny-adult-m.hra-x",
      "../anny-adult-m.hra-m",
    ]) {
      expect((await call(id)).status).toBe(404);
    }
    expect(opened).toEqual([]);
  });
});
