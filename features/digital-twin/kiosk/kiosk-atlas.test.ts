import { expect, test } from "bun:test";

import { groupKey, normaliseGroup } from "@/packages/anatomy/hra-groups";
import { ATLAS_IDS, type AtlasId, ATLASES } from "@/packages/anatomy/manifest";

import { anatomyReducer, initialAnatomyState } from "../anatomy/anatomy-state";
import { focusHighlights } from "@/packages/anatomy/twin-focus";

import { kioskAtlasFor, kioskFullBodyVessels } from "./kiosk-atlas";

test("the kiosk shows the HRA atlas for the body's sex, with BodyParts3D's vessels fitted in", () => {
  expect(kioskAtlasFor("male")).toBe("hra-m");
  expect(kioskAtlasFor("female")).toBe("hra-f");
  expect(kioskFullBodyVessels("hra-m")).toBe(true);
  expect(kioskFullBodyVessels("hra-f")).toBe(true);
  // Should HRA be missing, the fallback atlas keeps its own vessels.
  expect(kioskFullBodyVessels("bodyparts3d")).toBe(false);
});

test("on the kiosk's male atlas, the liver focus lights HRA male's liver alone", () => {
  const scheme = ATLASES[kioskAtlasFor("male")].scheme;
  const lit = focusHighlights("liver")[scheme];
  expect(lit).toEqual({ kind: "groups", ids: ["liver"] });
  const group = groupKey({ anatomical_structure_of: "#VHMLiver" }, "VHMLiver");
  expect(group && normaliseGroup(group)).toBe("liver");
  // BodyParts3D, by contrast, lights the liver's whole system.
  expect(focusHighlights("liver").bodyparts3d).toEqual({
    kind: "system",
    ids: ["metabolic"],
  });
});

test("without HRA male installed, the kiosk's chosen atlas falls back to BodyParts3D", () => {
  const only = (id: AtlasId) =>
    Object.fromEntries(ATLAS_IDS.map((atlas) => [atlas, atlas === id])) as Record<
      AtlasId,
      boolean
    >;
  // The kiosk twin's own dispatches, then the install status as the server answers it.
  const chosen = [
    { type: "bodySex", sex: "male" },
    { type: "atlas", atlasId: kioskAtlasFor("male") },
  ] as const;
  const at = (installed: Record<AtlasId, boolean>) =>
    [...chosen, { type: "installed", installed } as const].reduce(
      anatomyReducer,
      initialAnatomyState,
    ).atlasId;
  expect(at(only("bodyparts3d"))).toBe("bodyparts3d");
  expect(at({ ...only("bodyparts3d"), "hra-m": true })).toBe("hra-m");
});
