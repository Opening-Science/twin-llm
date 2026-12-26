import { describe, expect, it } from "bun:test";

import { ATLASES } from "@/packages/anatomy/manifest";

import { kioskAnatomyCredit } from "./kiosk-copy";

describe("kioskAnatomyCredit", () => {
  it("says nothing until the twin's atlas has loaded", () => {
    expect(kioskAnatomyCredit(null)).toBeNull();
  });

  it("credits HRA and the BodyParts3D vessels fitted into it, with the licence, link and changes", () => {
    for (const id of ["hra-m", "hra-f"] as const) {
      expect(kioskAnatomyCredit(id)).toBe(
        "Anatomy: HuBMAP Human Reference Atlas (humanatlas.io) and BodyParts3D, © The Database Center for Life Science; changed by open-twin-xr, vessels fitted by TwinLLM. Both CC BY 4.0 (creativecommons.org/licenses/by/4.0).",
      );
    }
  });

  it("credits BodyParts3D alone when the kiosk falls back to it", () => {
    expect(kioskAnatomyCredit("bodyparts3d")).toBe(
      "Anatomy: BodyParts3D, © The Database Center for Life Science; changed by open-twin-xr. CC BY 4.0 (creativecommons.org/licenses/by/4.0).",
    );
  });

  it("stays true to the pinned credits", () => {
    expect(ATLASES.bodyparts3d.attribution).toContain(
      "The Database Center for Life Science",
    );
    expect(ATLASES.bodyparts3d.attribution).toContain("Attribution 4.0");
    for (const id of ["hra-m", "hra-f"] as const) {
      expect(ATLASES[id].attribution).toContain("HuBMAP Human Reference Atlas");
      expect(ATLASES[id].attribution).toContain("humanatlas.io");
      expect(ATLASES[id].attribution).toContain("CC BY 4.0");
    }
  });
});
