import { describe, expect, test } from "bun:test";

import {
  anatomyManifest,
  LICENCE_PENDING,
  NOT_DRAWN_YET,
  parseIdList,
  WITHHELD_BY_DEFAULT,
} from "./app-manifest";
import { BRAINS } from "./brain";
import { DEMO_BODIES } from "./demo-bodies";
import { EFFECTS } from "./effects";
import { FITTED_ATLASES } from "./fitted-atlases";
import { ATLASES } from "./manifest";
import { NERVES } from "./nerves";
import { allPinnedFiles } from "./pinned-files";
import { RIGGED_BODIES } from "./rigged-bodies";
import { S0859_PIN } from "./skeletons";

const pins = allPinnedFiles();

describe("every pinned anatomy file", () => {
  test("is listed once, by every pin the anatomy package holds", () => {
    const fromSources = [
      ...Object.values(ATLASES),
      ...Object.values(DEMO_BODIES),
      ...Object.values(RIGGED_BODIES),
      ...Object.values(EFFECTS),
      S0859_PIN,
      ...Object.values(FITTED_ATLASES).flatMap((byAtlas) => Object.values(byAtlas)),
      ...Object.values(NERVES),
      ...Object.values(BRAINS),
    ].map(({ sha256 }) => sha256);
    expect(pins.map(({ sha256 }) => sha256).sort()).toEqual(fromSources.sort());
  });

  test("has a unique id and file name, inside the anatomy dir", () => {
    expect(new Set(pins.map(({ id }) => id)).size).toBe(pins.length);
    expect(new Set(pins.map(({ fileName }) => fileName)).size).toBe(pins.length);
    for (const { fileName } of pins) {
      expect(fileName.startsWith("/") || fileName.split("/").includes("..")).toBe(false);
    }
  });

  test("is pinned by a SHA-256 and a size, with a credit", () => {
    for (const pin of pins) {
      expect(pin.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(Number.isInteger(pin.bytes) && pin.bytes > 0).toBe(true);
      expect(pin.attribution.length).toBeGreaterThan(0);
      if (pin.url !== null) expect(pin.url.startsWith("https://")).toBe(true);
    }
  });
});

describe("the Mac app's anatomy manifest", () => {
  test("downloads what has an address and goes without the rest, by default", () => {
    const { version, files } = anatomyManifest(pins, []);
    expect(version).toBe(1);
    expect(files.map(({ id, delivery }) => [id, delivery])).toEqual(
      pins.map(({ id, url }) => [
        id,
        url === null || WITHHELD_BY_DEFAULT.includes(id) ? "unavailable" : "fetch",
      ]),
    );
  });

  test("downloads BodyParts3D and the glucose particles; a setting can still hold them back", () => {
    const delivery = (withheld?: readonly string[]) =>
      new Map(anatomyManifest(pins, [], withheld).files.map((f) => [f.id, f.delivery]));
    expect(LICENCE_PENDING).toEqual(["nerves.hra-f", "nerves.hra-m"]);
    expect(delivery().get("bodyparts3d")).toBe("fetch");
    expect(delivery().get("glucose-particles")).toBe("fetch");
    expect(delivery().get("hra-f")).toBe("fetch");
    expect(delivery().get("anny-adult-f")).toBe("fetch");
    const held = delivery(["bodyparts3d", "glucose-particles"]);
    expect(held.get("bodyparts3d")).toBe("unavailable");
    expect(held.get("glucose-particles")).toBe("unavailable");
    expect(() => anatomyManifest(pins, [], ["bodyparts3x"])).toThrow(
      "TWINLLM_ANATOMY_WITHHELD names no anatomy file",
    );
  });

  test("the nerves stay held back and the fitted atlases are made here; the ribcage and the brain regions download", () => {
    const files = anatomyManifest(pins, []).files;
    const unavailable = files
      .filter(({ delivery }) => delivery === "unavailable")
      .map(({ id }) => id);
    expect(unavailable).toContain("nerves.hra-f");
    expect(unavailable).toContain("nerves.hra-m");
    expect(unavailable).toContain("anny-adult-f.hra-f.fitted");
    // The brain's page draws its regions, so the app downloads them.
    expect(NOT_DRAWN_YET).toEqual([]);
    expect(unavailable).not.toContain("brain.hra-f");
    expect(unavailable).not.toContain("brain.hra-m");
    expect(files.find(({ id }) => id === "s0859")?.delivery).toBe("fetch");
  });

  test("every download made from CC BY work carries its licence address", () => {
    const files = new Map(anatomyManifest(pins, []).files.map((f) => [f.id, f]));
    for (const id of [
      "bodyparts3d",
      "hra-f",
      "hra-m",
      "glucose-particles",
      "s0859",
      "brain.hra-f",
      "brain.hra-m",
    ]) {
      expect(files.get(id)?.licenceUrl).toBe(
        "https://creativecommons.org/licenses/by/4.0/",
      );
    }
  });

  test("ships inside the app only what the build setting names", () => {
    const { files } = anatomyManifest(pins, ["hra-f", "nerves.hra-f"]);
    const bundled = files
      .filter(({ delivery }) => delivery === "bundled")
      .map(({ id }) => id);
    expect(bundled).toEqual(["hra-f", "nerves.hra-f"]);
  });

  test("refuses a setting that names no file, so a typo never ships", () => {
    expect(() => anatomyManifest(pins, ["hra-x"])).toThrow(
      "names no anatomy file: hra-x",
    );
  });

  test("carries what the launcher checks, and nothing else", () => {
    const rigged = anatomyManifest(pins, []).files.find(
      ({ id }) => id === "anny-adult-f.rigged",
    );
    expect(Object.keys(rigged ?? {}).sort()).toEqual(
      [
        "attribution",
        "bytes",
        "delivery",
        "fileName",
        "id",
        "licenceUrl",
        "name",
        "redirectHosts",
        "sha256",
        "sizeIsCap",
        "url",
      ].sort(),
    );
    expect(rigged?.redirectHosts.length).toBeGreaterThan(0);
    const atlas = anatomyManifest(pins, []).files.find(({ id }) => id === "hra-f");
    expect(atlas?.redirectHosts).toEqual([]);
    expect(atlas?.sizeIsCap).toBe(false);
  });

  test("reads the setting as a comma list", () => {
    expect(parseIdList(" hra-f, ,hra-m ")).toEqual(["hra-f", "hra-m"]);
    expect(parseIdList(undefined)).toEqual([]);
  });
});
