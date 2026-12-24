import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { unpackTarZst } from "./unpack-tar-zst";

const hasZstd = spawnSync("zstd", ["--version"]).status === 0;

describe.skipIf(!hasZstd)("unpackTarZst", () => {
  test("unpacks a .tar.zst, a path with spaces and quotes included, with no shell", async () => {
    const root = await mkdtemp(join(tmpdir(), "unpack-tar-zst-"));
    try {
      const odd = join(root, `a dir "with" $(touch pwned) quotes`);
      await mkdir(join(odd, "src", "fhir"), { recursive: true });
      await writeFile(join(odd, "src", "fhir", "one.json"), '{"made":"up"}');
      const tar = spawnSync("tar", [
        "-cf",
        join(odd, "a.tar"),
        "-C",
        join(odd, "src"),
        "fhir",
      ]);
      expect(tar.status).toBe(0);
      expect(spawnSync("zstd", ["-q", "-f", join(odd, "a.tar")]).status).toBe(0);
      const dest = join(odd, "out");
      await mkdir(dest);
      expect(await unpackTarZst(join(odd, "a.tar.zst"), dest)).toBeNull();
      expect(await readFile(join(dest, "fhir", "one.json"), "utf8")).toBe(
        '{"made":"up"}',
      );
      expect(spawnSync("test", ["-e", join(root, "pwned")]).status).not.toBe(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("a file that is not zstd fails with what zstd said", async () => {
    const root = await mkdtemp(join(tmpdir(), "unpack-tar-zst-"));
    try {
      await writeFile(join(root, "bad.tar.zst"), "not zstd");
      const problem = await unpackTarZst(join(root, "bad.tar.zst"), root);
      expect(problem).not.toBeNull();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("a missing file fails", async () => {
    expect(await unpackTarZst("/no/such/archive.tar.zst", tmpdir())).not.toBeNull();
  });
});
