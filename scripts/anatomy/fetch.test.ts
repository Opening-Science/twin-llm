import { createHash } from "node:crypto";

import { describe, expect, test } from "bun:test";

import { BRAIN_ATTRIBUTION, BRAINS } from "../../packages/anatomy/brain";
import {
  DEMO_BODIES,
  type DemoBodyEntry,
  type DemoBodyId,
} from "../../packages/anatomy/demo-bodies";
import { EFFECTS, type EffectEntry, type EffectId } from "../../packages/anatomy/effects";
import { ATLASES, type AtlasEntry, type AtlasId } from "../../packages/anatomy/manifest";
import { NERVES, NERVES_RELEASE_TAG } from "../../packages/anatomy/nerves";
import {
  RIGGED_ATTRIBUTION,
  RIGGED_BODIES,
  type RiggedBodyEntry,
} from "../../packages/anatomy/rigged-bodies";

import { runAnatomyFetch, type FetchDeps } from "./fetch";

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

/** Synthetic tiny "atlases" with honest pins, so no real download is needed. */
const BYTES: Record<AtlasId, Uint8Array<ArrayBuffer>> = {
  bodyparts3d: new Uint8Array([1, 2, 3, 4]),
  "hra-f": new Uint8Array([5, 6, 7]),
  "hra-m": new Uint8Array([8, 9]),
};

const SYNTHETIC: Record<AtlasId, AtlasEntry> = {
  bodyparts3d: { ...ATLASES.bodyparts3d, bytes: 4, sha256: sha256(BYTES.bodyparts3d) },
  "hra-f": { ...ATLASES["hra-f"], bytes: 3, sha256: sha256(BYTES["hra-f"]) },
  "hra-m": { ...ATLASES["hra-m"], bytes: 2, sha256: sha256(BYTES["hra-m"]) },
};

const DEMO_BYTES: Record<DemoBodyId, Uint8Array<ArrayBuffer>> = {
  "anny-adult-m": new Uint8Array([10, 11, 12]),
  "anny-adult-f": new Uint8Array([13, 14]),
};

const SYNTHETIC_DEMO: Record<DemoBodyId, DemoBodyEntry> = {
  "anny-adult-m": {
    ...DEMO_BODIES["anny-adult-m"],
    bytes: 3,
    sha256: sha256(DEMO_BYTES["anny-adult-m"]),
  },
  "anny-adult-f": {
    ...DEMO_BODIES["anny-adult-f"],
    bytes: 2,
    sha256: sha256(DEMO_BYTES["anny-adult-f"]),
  },
};

const RIGGED_BYTES: Record<DemoBodyId, Uint8Array<ArrayBuffer>> = {
  "anny-adult-m": new Uint8Array([20, 21, 22, 23]),
  "anny-adult-f": new Uint8Array([24, 25]),
};

const SYNTHETIC_RIGGED: Record<DemoBodyId, RiggedBodyEntry> = {
  "anny-adult-m": {
    ...RIGGED_BODIES["anny-adult-m"],
    bytes: 4,
    sha256: sha256(RIGGED_BYTES["anny-adult-m"]),
  },
  "anny-adult-f": {
    ...RIGGED_BODIES["anny-adult-f"],
    bytes: 2,
    sha256: sha256(RIGGED_BYTES["anny-adult-f"]),
  },
};

const EFFECT_BYTES = new Uint8Array([30, 31, 32]);

const SYNTHETIC_EFFECTS: Record<EffectId, EffectEntry> = {
  "glucose-particles": {
    ...EFFECTS["glucose-particles"],
    bytes: 3,
    sha256: sha256(EFFECT_BYTES),
  },
};

const EFFECT_ASSET = "glucose-particles";

const ASSET_HOST =
  "https://release-assets.githubusercontent.com/github-production-release-asset/1/";

const riggedIdFor = (url: string): DemoBodyId | undefined =>
  (Object.keys(SYNTHETIC_RIGGED) as DemoBodyId[]).find(
    (key) => SYNTHETIC_RIGGED[key].url === url,
  );

const harness = (
  serve: (url: string) => Response,
  existing: Record<string, Uint8Array> = {},
) => {
  const written: Record<string, Uint8Array> = {};
  const requested: string[] = [];
  const out: string[] = [];
  const err: string[] = [];
  const deps: FetchDeps = {
    fetch: async (url, init) => {
      requested.push(url);
      // Only the release downloads may see a redirect, and they follow it by hand.
      const release =
        riggedIdFor(url) !== undefined ||
        url === SYNTHETIC_EFFECTS["glucose-particles"].url ||
        url.startsWith(ASSET_HOST);
      expect(init.redirect).toBe(release ? "manual" : "error");
      return serve(url);
    },
    readFile: async (path) => existing[path] ?? written[path] ?? null,
    writeFileAtomic: async (path, bytes) => {
      written[path] = bytes;
    },
    mkdir: async () => undefined,
    sha256,
    dir: "/atlases",
    atlases: SYNTHETIC,
    demoBodies: SYNTHETIC_DEMO,
    riggedBodies: SYNTHETIC_RIGGED,
    effects: SYNTHETIC_EFFECTS,
    // Unpublished here, so a plain fetch leaves them out; their own tests publish them.
    skeleton: { fileName: "s0859.reference.glb", sha256: "0".repeat(64), url: null },
    nerves: {
      "hra-f": { ...NERVES["hra-f"], url: null },
      "hra-m": { ...NERVES["hra-m"], url: null },
    },
    brains: {
      "hra-f": { ...BRAINS["hra-f"], url: null },
      "hra-m": { ...BRAINS["hra-m"], url: null },
    },
  };
  const io = {
    stdout: { write: (chunk: string) => void out.push(chunk) },
    stderr: { write: (chunk: string) => void err.push(chunk) },
  };
  return { deps, io, written, requested, out, err };
};

const byUrl = (url: string): Response => {
  const id = (Object.keys(SYNTHETIC) as AtlasId[]).find(
    (key) => SYNTHETIC[key].url === url,
  );
  const demoId = (Object.keys(SYNTHETIC_DEMO) as DemoBodyId[]).find(
    (key) => SYNTHETIC_DEMO[key].url === url,
  );
  const riggedId = riggedIdFor(url);
  if (id) return new Response(BYTES[id]);
  if (demoId) return new Response(DEMO_BYTES[demoId]);
  // GitHub answers a release download with a redirect to its asset host.
  if (riggedId)
    return new Response(null, {
      status: 302,
      headers: { location: `${ASSET_HOST}${riggedId}` },
    });
  if (url === SYNTHETIC_EFFECTS["glucose-particles"].url)
    return new Response(null, {
      status: 302,
      headers: { location: `${ASSET_HOST}${EFFECT_ASSET}` },
    });
  if (url === `${ASSET_HOST}${EFFECT_ASSET}`) return new Response(EFFECT_BYTES);
  const asset = (Object.keys(RIGGED_BYTES) as DemoBodyId[]).find(
    (key) => url === `${ASSET_HOST}${key}`,
  );
  if (asset) return new Response(RIGGED_BYTES[asset]);
  return new Response("missing", { status: 404 });
};

describe("runAnatomyFetch", () => {
  test("downloads, verifies and writes every atlas, demo body and rigged body, then prints the credits", async () => {
    const h = harness(byUrl);
    expect(await runAnatomyFetch([], h.io, h.deps)).toBe(0);
    expect(Object.keys(h.written).sort()).toEqual([
      "/atlases/anny-adult-f.pose-bodyparts3d.glb",
      "/atlases/anny-adult-f.rigged.glb",
      "/atlases/anny-adult-m.pose-bodyparts3d.glb",
      "/atlases/anny-adult-m.rigged.glb",
      "/atlases/bodyparts3d.ao.glb",
      "/atlases/glucose-particles/glucose-particles.glb",
      "/atlases/hra-m.ao.glb",
      "/atlases/hra.ao.glb",
    ]);
    expect(h.out.join("")).toContain(
      "Glucose particles (illustrative): installed (0.0 MB).",
    );
    expect(h.out.join("")).toContain(EFFECTS["glucose-particles"].attribution);
    expect(h.out.join("")).toContain("ANNY adult (male), rigged: installed (0.0 MB).");
    expect(h.out.join("")).toContain(RIGGED_ATTRIBUTION);
    expect(h.out.join("")).toContain("ANNY adult (female): installed (0.0 MB).");
    expect(h.out.join("").split(DEMO_BODIES["anny-adult-m"].attribution).length).toBe(2);
    const output = h.out.join("");
    expect(output).toContain("BodyParts3D: installed (0.0 MB).");
    expect(output).toContain(ATLASES.bodyparts3d.attribution);
    expect(output).toContain(ATLASES["hra-f"].attribution);
    expect(output.split(ATLASES["hra-f"].attribution).length).toBe(2);
    expect(output).toContain("published by DBCLS under CC BY 4.0");
  });

  test("--effect fetches one effect from its release, into its own folder", async () => {
    const h = harness(byUrl);
    expect(await runAnatomyFetch(["--effect", "glucose-particles"], h.io, h.deps)).toBe(
      0,
    );
    expect(h.requested).toEqual([
      SYNTHETIC_EFFECTS["glucose-particles"].url,
      `${ASSET_HOST}${EFFECT_ASSET}`,
    ]);
    expect(Object.keys(h.written)).toEqual([
      "/atlases/glucose-particles/glucose-particles.glb",
    ]);
    expect(h.out.join("")).toContain("published by DBCLS under CC BY 4.0");
  });

  test("refuses an unknown effect", async () => {
    const h = harness(byUrl);
    expect(await runAnatomyFetch(["--effect", "sparkles"], h.io, h.deps)).toBe(2);
    expect(h.err.join("")).toBe('Unknown effect "sparkles". Known: glucose-particles.\n');
  });

  test("writes nothing when the checksum does not match", async () => {
    const h = harness(() => new Response(new Uint8Array([9, 9, 9, 9])));
    expect(await runAnatomyFetch(["--atlas", "bodyparts3d"], h.io, h.deps)).toBe(1);
    expect(h.written).toEqual({});
    expect(h.err.join("")).toBe("Checksum mismatch for BodyParts3D; nothing written.\n");
  });

  test("stops reading past the pinned size", async () => {
    const h = harness(() => new Response(new Uint8Array([1, 2, 3, 4, 5, 6])));
    expect(await runAnatomyFetch(["--atlas", "hra-m"], h.io, h.deps)).toBe(1);
    expect(h.written).toEqual({});
    expect(h.err.join("")).toBe(
      "HuBMAP HRA (male donor) is larger than its pin; nothing written.\n",
    );
  });

  test("skips an atlas that is already installed", async () => {
    const h = harness(byUrl, { "/atlases/hra.ao.glb": BYTES["hra-f"] });
    expect(await runAnatomyFetch(["--atlas", "hra-f"], h.io, h.deps)).toBe(0);
    expect(h.requested).toEqual([]);
    expect(h.out[0]).toBe("HuBMAP HRA (female donor): already installed.\n");
  });

  test("--check reports without downloading and fails when something is missing", async () => {
    const h = harness(byUrl, { "/atlases/bodyparts3d.ao.glb": BYTES.bodyparts3d });
    expect(await runAnatomyFetch(["--check"], h.io, h.deps)).toBe(1);
    expect(h.requested).toEqual([]);
    expect(h.out.slice(0, 3)).toEqual([
      "BodyParts3D: already installed.\n",
      "HuBMAP HRA (female donor): not installed.\n",
      "HuBMAP HRA (male donor): not installed.\n",
    ]);
  });

  test("reports an HTTP failure plainly", async () => {
    const h = harness(() => new Response("nope", { status: 503 }));
    expect(await runAnatomyFetch(["--atlas", "hra-f"], h.io, h.deps)).toBe(1);
    expect(h.err.join("")).toBe(
      "Could not download HuBMAP HRA (female donor) (HTTP 503).\n",
    );
  });

  test("rejects an unknown atlas id", async () => {
    const h = harness(byUrl);
    expect(await runAnatomyFetch(["--atlas", "z-anatomy"], h.io, h.deps)).toBe(2);
    expect(h.err.join("")).toBe(
      'Unknown atlas "z-anatomy". Known: bodyparts3d, hra-f, hra-m.\n',
    );
  });

  test("a write failure is reported plainly and the next atlas still installs", async () => {
    const h = harness(byUrl);
    const failing = {
      ...h.deps,
      writeFileAtomic: async (path: string, bytes: Uint8Array) => {
        if (path.endsWith("bodyparts3d.ao.glb")) throw new Error("ENOSPC");
        await h.deps.writeFileAtomic(path, bytes);
      },
    };
    expect(await runAnatomyFetch(["--skip-rigged"], h.io, failing)).toBe(1);
    expect(h.err.join("")).toBe("Could not write BodyParts3D to /atlases.\n");
    expect(Object.keys(h.written).sort()).toEqual([
      "/atlases/anny-adult-f.pose-bodyparts3d.glb",
      "/atlases/anny-adult-m.pose-bodyparts3d.glb",
      "/atlases/glucose-particles/glucose-particles.glb",
      "/atlases/hra-m.ao.glb",
      "/atlases/hra.ao.glb",
    ]);
  });

  test("--demo fetches only that demo body and credits ANNY alone", async () => {
    const h = harness(byUrl);
    expect(await runAnatomyFetch(["--demo", "anny-adult-f"], h.io, h.deps)).toBe(0);
    expect(h.requested).toEqual([SYNTHETIC_DEMO["anny-adult-f"].url]);
    expect(Object.keys(h.written)).toEqual([
      "/atlases/anny-adult-f.pose-bodyparts3d.glb",
    ]);
    expect(h.out).toEqual([
      "ANNY adult (female): installed (0.0 MB).\n",
      "\nCredit wherever these models are shown:\n",
      `  ${DEMO_BODIES["anny-adult-f"].attribution}\n`,
    ]);
  });

  test("--atlas alone does not fetch demo bodies", async () => {
    const h = harness(byUrl);
    expect(await runAnatomyFetch(["--atlas", "hra-m"], h.io, h.deps)).toBe(0);
    expect(h.requested).toEqual([SYNTHETIC["hra-m"].url]);
  });

  test("a demo body with the wrong bytes writes nothing", async () => {
    const h = harness(() => new Response(new Uint8Array([1, 1, 1])));
    expect(await runAnatomyFetch(["--demo", "anny-adult-m"], h.io, h.deps)).toBe(1);
    expect(h.written).toEqual({});
    expect(h.err.join("")).toBe(
      "Checksum mismatch for ANNY adult (male); nothing written.\n",
    );
  });

  test("--rigged follows the release redirect to GitHub's asset host and checks the pin", async () => {
    const h = harness(byUrl);
    expect(await runAnatomyFetch(["--rigged", "anny-adult-f"], h.io, h.deps)).toBe(0);
    expect(h.requested).toEqual([
      SYNTHETIC_RIGGED["anny-adult-f"].url,
      `${ASSET_HOST}anny-adult-f`,
    ]);
    expect(h.written).toEqual({
      "/atlases/anny-adult-f.rigged.glb": RIGGED_BYTES["anny-adult-f"],
    });
  });

  test("a release redirect anywhere but GitHub's hosts is refused", async () => {
    const h = harness(
      () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://example.com/anny.glb" },
        }),
    );
    expect(await runAnatomyFetch(["--rigged", "anny-adult-m"], h.io, h.deps)).toBe(1);
    expect(h.requested).toEqual([SYNTHETIC_RIGGED["anny-adult-m"].url]);
    expect(h.written).toEqual({});
    expect(h.err.join("")).toBe(
      "Could not download ANNY adult (male), rigged: redirected somewhere unexpected; nothing written. It comes from release anatomy-rigged-v1; bun run anatomy:bake-rigged bakes it locally instead (needs uv).\n",
    );
  });

  test("a missing release asset names the release and the bake", async () => {
    const h = harness(() => new Response("Not Found", { status: 404 }));
    expect(await runAnatomyFetch(["--rigged", "anny-adult-m"], h.io, h.deps)).toBe(1);
    expect(h.err.join("")).toBe(
      "Could not download ANNY adult (male), rigged (HTTP 404). It comes from release anatomy-rigged-v1; bun run anatomy:bake-rigged bakes it locally instead (needs uv).\n",
    );
  });

  test("a release download with the wrong bytes writes nothing", async () => {
    const h = harness((url) =>
      url.startsWith(ASSET_HOST) ? new Response(new Uint8Array([7, 7])) : byUrl(url),
    );
    expect(await runAnatomyFetch(["--rigged", "anny-adult-f"], h.io, h.deps)).toBe(1);
    expect(h.written).toEqual({});
    expect(h.err.join("")).toBe(
      "Checksum mismatch for ANNY adult (female), rigged; nothing written.\n",
    );
  });

  test("--skip-rigged leaves the rigged bodies out of a full fetch", async () => {
    const h = harness(byUrl);
    expect(await runAnatomyFetch(["--skip-rigged"], h.io, h.deps)).toBe(0);
    expect(Object.keys(h.written).filter((path) => path.includes("rigged"))).toEqual([]);
    // Three atlases, two demo bodies, and the effect's release download and redirect.
    expect(h.requested.length).toBe(7);
  });

  test("rejects an unknown demo body id", async () => {
    const h = harness(byUrl);
    expect(await runAnatomyFetch(["--demo", "smpl-x"], h.io, h.deps)).toBe(2);
    expect(h.err.join("")).toBe(
      'Unknown demo body "smpl-x". Known: anny-adult-m, anny-adult-f.\n',
    );
    expect(h.requested).toEqual([]);
  });
});

describe("anatomy:fetch --skeleton", () => {
  const BUILD = new Uint8Array([40, 41, 42]);
  const pin = { fileName: "s0859.reference.glb", sha256: sha256(BUILD) };

  test("checks a build copied in by hand and prints its credit", async () => {
    const h = harness(byUrl, { "/atlases/s0859.reference.glb": BUILD });
    const code = await runAnatomyFetch(["--skeleton", "s0859"], h.io, {
      ...h.deps,
      skeleton: { ...pin, url: null },
    });
    expect(code).toBe(0);
    expect(h.requested).toEqual([]);
    expect(h.out.join("")).toContain("TotalSegmentator");
  });

  test("while unpublished, a missing or wrong build downloads nothing and says so", async () => {
    const cases: Record<string, Uint8Array>[] = [
      {},
      { "/atlases/s0859.reference.glb": new Uint8Array([1]) },
    ];
    for (const existing of cases) {
      const h = harness(byUrl, existing);
      const code = await runAnatomyFetch(["--skeleton", "s0859"], h.io, {
        ...h.deps,
        skeleton: { ...pin, url: null },
      });
      expect(code).toBe(1);
      expect(h.requested).toEqual([]);
      expect(Object.keys(h.written)).toEqual([]);
      expect(h.err.join("")).toContain("not published yet");
    }
  });

  test("is not part of a plain fetch while unpublished, and unknown skeletons are refused", async () => {
    const h = harness(byUrl);
    await runAnatomyFetch(["--check"], h.io, {
      ...h.deps,
      skeleton: { ...pin, url: null },
    });
    expect(h.out.join("")).not.toContain("s0859");
    expect(await runAnatomyFetch(["--skeleton", "s9999"], h.io, h.deps)).toBe(2);
  });

  test("once published, a plain fetch downloads it through its release's redirect", async () => {
    const url =
      "https://github.com/Opening-Science/twin-llm/releases/download/anatomy-ribcage-v1/s0859.reference.glb";
    const serve = (asked: string): Response =>
      asked === url
        ? new Response(null, { status: 302, headers: { location: `${ASSET_HOST}s0859` } })
        : asked === `${ASSET_HOST}s0859`
          ? new Response(BUILD)
          : byUrl(asked);
    const h = harness(serve);
    const code = await runAnatomyFetch(["--skip-rigged"], h.io, {
      ...h.deps,
      fetch: async (asked) => {
        h.requested.push(asked);
        return serve(asked);
      },
      skeleton: { ...pin, url },
    });
    expect(code).toBe(0);
    expect(h.written["/atlases/s0859.reference.glb"]).toEqual(BUILD);
    expect(h.out.join("")).toContain("TotalSegmentator");
  });
});

describe("anatomy:fetch --nerves", () => {
  const FILE = new Uint8Array([50, 51, 52, 53]);
  const url = `https://github.com/Opening-Science/twin-llm/releases/download/${NERVES_RELEASE_TAG}/z-anatomy-nerves.hra-f.glb`;
  const published = {
    "hra-f": { ...NERVES["hra-f"], url, bytes: 4, sha256: sha256(FILE) },
    "hra-m": { ...NERVES["hra-m"], url: null },
  };
  const serve = (asked: string): Response =>
    asked === url
      ? new Response(null, {
          status: 302,
          headers: { location: `${ASSET_HOST}nerves-f` },
        })
      : asked === `${ASSET_HOST}nerves-f`
        ? new Response(FILE)
        : byUrl(asked);

  test("downloads one atlas's nerves from their own release, into the nerves folder, with the share-alike credit", async () => {
    const h = harness(serve);
    const code = await runAnatomyFetch(["--nerves", "hra-f"], h.io, {
      ...h.deps,
      fetch: async (asked) => {
        h.requested.push(asked);
        return serve(asked);
      },
      nerves: published,
    });
    expect(code).toBe(0);
    expect(Object.keys(h.written)).toEqual([
      "/atlases/nerves/z-anatomy-nerves.hra-f.glb",
    ]);
    expect(h.out.join("")).toContain("CC BY-SA 4.0");
  });

  test("a plain fetch takes the published ones only, and unknown atlases are refused", async () => {
    const h = harness(serve);
    expect(
      await runAnatomyFetch(["--skip-rigged"], h.io, {
        ...h.deps,
        fetch: async (asked) => {
          h.requested.push(asked);
          return serve(asked);
        },
        nerves: published,
      }),
    ).toBe(0);
    expect(h.requested).toContain(url);
    expect(h.requested.some((asked) => asked.includes("hra-m.glb"))).toBe(false);
    expect(await runAnatomyFetch(["--nerves", "bodyparts3d"], h.io, h.deps)).toBe(2);
  });
});

describe("anatomy:fetch --brain", () => {
  const FILE = new Uint8Array([60, 61, 62, 63, 64]);
  const brains = {
    "hra-f": { ...BRAINS["hra-f"], bytes: 5, sha256: sha256(FILE) },
    "hra-m": { ...BRAINS["hra-m"], url: null },
  };
  const serve = (asked: string): Response =>
    asked === BRAINS["hra-f"].url ? new Response(FILE) : byUrl(asked);

  test("downloads one atlas's brain regions, refusing a redirect, with their credit", async () => {
    const h = harness(serve);
    expect(await runAnatomyFetch(["--brain", "hra-f"], h.io, { ...h.deps, brains })).toBe(
      0,
    );
    expect(h.requested).toEqual([String(BRAINS["hra-f"].url)]);
    expect(Object.keys(h.written)).toEqual(["/atlases/brain/3d-allen-f-brain.glb"]);
    expect(h.out.join("")).toContain(BRAIN_ATTRIBUTION);
  });

  test("writes nothing when the bytes are not the pinned ones", async () => {
    const h = harness(() => new Response(new Uint8Array([60, 61, 62, 63, 65])));
    expect(await runAnatomyFetch(["--brain", "hra-f"], h.io, { ...h.deps, brains })).toBe(
      1,
    );
    expect(h.written).toEqual({});
  });

  test("a plain fetch takes them too, and BodyParts3D is refused", async () => {
    const h = harness(serve);
    expect(await runAnatomyFetch(["--skip-rigged"], h.io, { ...h.deps, brains })).toBe(0);
    expect(Object.keys(h.written)).toContain("/atlases/brain/3d-allen-f-brain.glb");
    expect(await runAnatomyFetch(["--brain", "bodyparts3d"], h.io, h.deps)).toBe(2);
    expect(h.err.join("")).toContain('No brain region file for "bodyparts3d"');
  });
});
