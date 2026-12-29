import { describe, expect, test } from "bun:test";

import { BRAIN_ATLAS_IDS, brainApiUrl, BRAINS, isBrainAtlasId } from "./brain";
import { ATLASES } from "./manifest";

describe("the brain region files", () => {
  test("each belongs to its own HRA atlas and comes from the versioned address of that sex", () => {
    for (const id of BRAIN_ATLAS_IDS) {
      const { atlasId, url } = BRAINS[id];
      expect(atlasId).toBe(id);
      expect(url).toContain(`/brain-${ATLASES[id].donor}/v1.4/`);
      expect(ATLASES[id].scheme).toBe("hra");
    }
    expect(BRAINS["hra-f"].sha256).not.toBe(BRAINS["hra-m"].sha256);
  });

  test("the viewer's address is this site's own and changes with the bytes", () => {
    expect(brainApiUrl("hra-f")).toBe("/api/anatomy/brain/hra-f?v=f20d87a347f8d5c6");
    expect(brainApiUrl("hra-m")).toBe("/api/anatomy/brain/hra-m?v=c97d7d0b9ff0baeb");
  });

  test("BodyParts3D has none", () => {
    expect(isBrainAtlasId("hra-m")).toBe(true);
    expect(isBrainAtlasId("bodyparts3d")).toBe(false);
    expect(isBrainAtlasId(null)).toBe(false);
  });
});
