import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PHANTOM_ID, writePhantom } from "./phantom";
import { DEFAULT_SCAN_DIR, listScans, readScanFile, resolveScanDir } from "./scan-store";

let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "scan-viewer-"));
  await writePhantom(root);
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("scan store", () => {
  test("resolves the folder from the setting or the default", () => {
    expect(resolveScanDir(null, "/repo")).toBe(join("/repo", DEFAULT_SCAN_DIR));
    expect(resolveScanDir("/data/scans", "/repo")).toBe("/data/scans");
    expect(resolveScanDir("scans", "/repo")).toBe("/repo/scans");
  });

  test("a missing folder means no scan is installed", async () => {
    expect(await listScans(join(root, "nowhere"))).toEqual({ state: "missing" });
  });

  test("lists the phantom and shows a broken manifest as broken", async () => {
    await mkdir(join(root, "broken"), { recursive: true });
    await writeFile(join(root, "broken", "manifest.json"), "{ not json");
    await mkdir(join(root, "empty-folder"), { recursive: true });
    const list = await listScans(root);
    expect(list.state).toBe("ready");
    if (list.state !== "ready") return;
    expect(list.scans.map((s) => [s.id, s.ok])).toEqual([
      ["broken", false],
      [PHANTOM_ID, true],
    ]);
  });

  test("serves a listed file whose checksum matches", async () => {
    const file = await readScanFile(root, PHANTOM_ID, "axial/001.webp");
    expect(file.state).toBe("ok");
    if (file.state === "ok")
      expect(new TextDecoder().decode(file.bytes)).toBe("made-up axial 1");
  });

  test("refuses unlisted files and paths outside the folder", async () => {
    expect((await readScanFile(root, PHANTOM_ID, "manifest.json")).state).toBe(
      "not-found",
    );
    expect((await readScanFile(root, PHANTOM_ID, "axial/999.webp")).state).toBe(
      "not-found",
    );
    expect((await readScanFile(root, PHANTOM_ID, "../broken/manifest.json")).state).toBe(
      "not-found",
    );
    expect((await readScanFile(root, "../x", "axial/001.webp")).state).toBe("not-found");
  });

  test("refuses a changed file as a mismatch", async () => {
    await writeFile(join(root, PHANTOM_ID, "axial/002.webp"), "changed");
    expect((await readScanFile(root, PHANTOM_ID, "axial/002.webp")).state).toBe(
      "mismatch",
    );
    expect((await readScanFile(root, PHANTOM_ID, "axial/000.webp")).state).toBe("ok");
  });
});
