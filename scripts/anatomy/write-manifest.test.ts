import { describe, expect, test } from "bun:test";

import { allPinnedFiles } from "../../packages/anatomy/pinned-files";

import { runAnatomyFetch } from "./fetch";
import { MANIFEST_FILE, writeAnatomyManifest } from "./write-manifest";

const written = async (env: Record<string, string>) => {
  const files = new Map<string, string>();
  const path = await writeAnatomyManifest({
    env,
    root: "/synthetic",
    writeFile: async (to, text) => {
      files.set(to, text);
    },
    log: () => {},
  });
  return { path, files };
};

describe("the anatomy manifest step after `next build`", () => {
  test("writes beside the standalone server only for a standalone build", async () => {
    expect((await written({})).files.size).toBe(0);
    const { path, files } = await written({ TWINLLM_STANDALONE: "1" });
    expect(path).toBe(`/synthetic/.next/standalone/${MANIFEST_FILE}`);
    const manifest = JSON.parse(files.get(path ?? "") ?? "{}");
    expect(manifest.files.length).toBe(allPinnedFiles().length);
  });

  test("takes the bundled list from TWINLLM_ANATOMY_BUNDLED", async () => {
    const { path, files } = await written({
      TWINLLM_STANDALONE: "1",
      TWINLLM_ANATOMY_BUNDLED: "hra-f,hra-m",
    });
    const manifest = JSON.parse(files.get(path ?? "") ?? "{}");
    const bundled = manifest.files
      .filter((file: { delivery: string }) => file.delivery === "bundled")
      .map((file: { id: string }) => file.id);
    expect(bundled).toEqual(["hra-f", "hra-m"]);
  });

  test("a withheld setting replaces the default list", async () => {
    const read = async (env: Record<string, string>, id: string) => {
      const { path, files } = await written({ TWINLLM_STANDALONE: "1", ...env });
      const manifest = JSON.parse(files.get(path ?? "") ?? "{}");
      return manifest.files.find((file: { id: string }) => file.id === id).delivery;
    };
    expect(await read({}, "nerves.hra-f")).toBe("unavailable");
    expect(await read({}, "brain.hra-f")).toBe("unavailable");
    expect(await read({}, "bodyparts3d")).toBe("fetch");
    const none = { TWINLLM_ANATOMY_WITHHELD: "" };
    expect(await read(none, "nerves.hra-f")).toBe("fetch");
    const atlas = { TWINLLM_ANATOMY_WITHHELD: "bodyparts3d" };
    expect(await read(atlas, "bodyparts3d")).toBe("unavailable");
    expect(await read(atlas, "nerves.hra-f")).toBe("fetch");
  });

  test("offers to download exactly what anatomy:fetch downloads", async () => {
    // The same pins: what `anatomy:fetch` fetches with no selection is what the
    // manifest marks "fetch" with nothing withheld.
    const names: string[] = [];
    await runAnatomyFetch(
      ["--check"],
      {
        stdout: { write: (line) => names.push(line.replace(/: not installed\.\n$/, "")) },
        stderr: { write: () => {} },
      },
      {
        fetch: () => Promise.reject(new Error("no network in tests")),
        readFile: async () => null,
        writeFileAtomic: async () => {},
        mkdir: async () => {},
        sha256: () => "",
        dir: "/synthetic",
      },
    );
    const { path, files } = await written({
      TWINLLM_STANDALONE: "1",
      TWINLLM_ANATOMY_WITHHELD: "",
    });
    const manifest = JSON.parse(files.get(path ?? "") ?? "{}");
    const toFetch = manifest.files
      .filter((file: { delivery: string }) => file.delivery === "fetch")
      .map((file: { name: string }) => file.name);
    expect(names.sort()).toEqual(toFetch.sort());
  });
});
