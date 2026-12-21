import { expect, test } from "bun:test";

import { groupKey, normaliseGroup } from "@/packages/anatomy/hra-groups";
import { ATLASES } from "@/packages/anatomy/manifest";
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
