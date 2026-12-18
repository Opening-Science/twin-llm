import { describe, expect, test } from "bun:test";
import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from "three";
import { type GLTF } from "three/addons/loaders/GLTFLoader.js";

import { partShown } from "@/packages/anatomy/layers";
import { ATLASES } from "@/packages/anatomy/manifest";
import { nervesApiUrl, NERVE_ATTRIBUTION } from "@/packages/anatomy/nerves";

import { type AnatomyLoad } from "./anatomy-state";
import { NERVES_NOT_INSTALLED_API } from "./anatomy-copy";
import { createNervesHandler } from "./nerves-handler";
import {
  hasPeripheralNerves,
  keepAtlasFrame,
  withPeripheralNerves,
  type LoadAtlas,
} from "./peripheral-nerves";
import { prepareAtlas } from "./prepare-atlas";

const mesh = (name: string, group: string, positions: number[]) => {
  const node = new Mesh(
    new BufferGeometry().setAttribute(
      "position",
      new Float32BufferAttribute(positions, 3),
    ),
  );
  node.name = name;
  node.userData = { anatomical_structure_of: group };
  return node;
};

const gltf = (...children: Mesh[]): GLTF => {
  const scene = new Group();
  scene.add(...children);
  return { scene } as unknown as GLTF;
};

/** A tiny HRA female: skin, spinal cord and liver; nerves that reach wider than them. */
const atlas = () =>
  gltf(
    mesh("skin", "#VHFSkinV1.2", [-1, 0, 0, 1, 0, 0, 0, 2, 0]),
    mesh("cord", "#VHFSpinalCord", [0, 1, 0.1, 0.01, 1.5, 0.1, 0, 1.2, 0.12]),
    mesh("liver", "#VHFLiver", [-0.2, 1, -0.1, 0.1, 1, -0.1, 0, 1.1, 0]),
  );
const nerves = () =>
  gltf(
    mesh(
      "BrachialPlexus_F",
      "#VHFBrachialPlexus",
      [0.5, 1.4, 0, 0.7, 1.2, 0, 0.6, 1, 0.3],
    ),
    mesh("VagusNerve_F", "#VHFVagusNerve", [0, 1.3, 0, 0.01, 1.1, 0, 0, 1.2, 0.01]),
  );

const none = () => undefined;
const live = () => false;

const ready = (prepared: ReturnType<typeof prepareAtlas>): AnatomyLoad => ({
  kind: "ready",
  presentLayers: [...prepared.presentLayers],
  systems: prepared.systems,
  partSystems: prepared.partSystems,
  groups: prepared.groups,
  parts: prepared.views,
  anchor: "hips",
  fitOk: true,
});

describe("peripheral nerves", () => {
  test("installed: they join the nervous system and the atlas keeps its frame", async () => {
    const asked: string[] = [];
    const load = withPeripheralNerves(
      async () => atlas(),
      "hra-f",
      async (url) => {
        asked.push(url);
        return nerves();
      },
    );
    const without = keepAtlasFrame(prepareAtlas(atlas().scene, ATLASES["hra-f"]));
    const prepared = keepAtlasFrame(
      prepareAtlas((await load("/atlas", none, live)).scene, ATLASES["hra-f"]),
    );

    expect(asked).toEqual([nervesApiUrl("hra-f")]);
    const nerveParts = prepared.parts.filter((part) => part.name.endsWith("_F"));
    expect(nerveParts.map((part) => [part.layer, part.system, part.group])).toEqual([
      ["organs", "nervous", "brachialplexus"],
      ["organs", "nervous", "vagusnerve"],
    ]);
    expect(prepared.groups.map((group) => group.label)).toContain("Brachial plexus");
    expect(prepared.box.equals(without.box)).toBe(true);
    expect(hasPeripheralNerves(ready(prepared))).toBe(true);
    expect(hasPeripheralNerves(ready(without))).toBe(false);
  });

  test("missing: a failed nerve load leaves the atlas exactly as before", async () => {
    const load = withPeripheralNerves(
      async () => atlas(),
      "hra-f",
      async () => {
        throw new Error("404");
      },
    );
    const prepared = keepAtlasFrame(
      prepareAtlas((await load("/atlas", none, live)).scene, ATLASES["hra-f"]),
    );
    const before = prepareAtlas(atlas().scene, ATLASES["hra-f"]);
    expect(prepared.parts.map((part) => part.name)).toEqual(
      before.parts.map((part) => part.name),
    );
    expect(prepared.box.equals(before.box)).toBe(true);
    expect(hasPeripheralNerves(ready(prepared))).toBe(false);
  });

  test("BodyParts3D has no nerve file, so its loader is left alone", () => {
    const load: LoadAtlas = async () => atlas();
    expect(withPeripheralNerves(load, "bodyparts3d")).toBe(load);
  });

  test("the Nervous toggle hides them, other systems leave them shown", async () => {
    const load = withPeripheralNerves(
      async () => atlas(),
      "hra-f",
      async () => nerves(),
    );
    const prepared = prepareAtlas((await load("/a", none, live)).scene, ATLASES["hra-f"]);
    const layers = { muscle: true, skeleton: true, organs: true };
    const nerveParts = prepared.parts.filter((part) => part.name.endsWith("_F"));
    expect(nerveParts.length).toBe(2);
    expect(nerveParts.some((part) => partShown(part, layers, ["nervous"]))).toBe(false);
    expect(nerveParts.every((part) => partShown(part, layers, ["metabolic"]))).toBe(true);
  });

  test("the credit is the approved wording", () => {
    expect(NERVE_ATTRIBUTION).toBe(
      "Nerves from Z-Anatomy (z-anatomy.com), based on BodyParts3D © The Database Center for Life Science, CC BY-SA 4.0; fitted to this body by TwinLLM.",
    );
  });
});

describe("GET /api/anatomy/nerves/:atlasId", () => {
  const BYTES = new Uint8Array([103, 108, 84, 70, 2, 0, 0, 0]);

  test("serves an installed file with its pin, and an uncached 404 when missing", async () => {
    const opened: string[] = [];
    const GET = createNervesHandler({
      openNerves: async (id) => {
        opened.push(id);
        return id === "hra-f" ? BYTES : null;
      },
    });
    const ok = await GET(new Request(`http://local${nervesApiUrl("hra-f")}`), {
      params: Promise.resolve({ atlasId: "hra-f" }),
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    const missing = await GET(new Request("http://local/api/anatomy/nerves/hra-m"), {
      params: Promise.resolve({ atlasId: "hra-m" }),
    });
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("no-store");
    expect(await missing.json()).toEqual({
      error: NERVES_NOT_INSTALLED_API,
      installed: false,
    });
    const unknown = await GET(new Request("http://local/api/anatomy/nerves/x"), {
      params: Promise.resolve({ atlasId: "bodyparts3d" }),
    });
    expect(unknown.status).toBe(404);
    expect(opened).toEqual(["hra-f", "hra-m"]);
  });
});
