import { describe, expect, test } from "bun:test";

import type { AtlasId } from "@/packages/anatomy/manifest";

import { firstBrainRegions } from "./atlas-parts-server";

/** As if only these atlases had their brain regions installed. */
const installed =
  (...ids: readonly AtlasId[]) =>
  async (id: AtlasId) =>
    ids.includes(id) ? `/brain/${id}` : null;

describe("the atlas a lobe's page is drawn from", () => {
  test("none where no regions file is installed, so no lobe is offered", async () => {
    expect(await firstBrainRegions(["hra-f", "hra-m"], installed())).toBeNull();
  });

  test("the first in the order asked for", async () => {
    expect(
      await firstBrainRegions(["hra-m", "hra-f"], installed("hra-f", "hra-m")),
    ).toEqual({ id: "hra-m", url: "/brain/hra-m" });
  });

  test("the next one where the first has none", async () => {
    expect(await firstBrainRegions(["hra-f", "hra-m"], installed("hra-m"))).toEqual({
      id: "hra-m",
      url: "/brain/hra-m",
    });
  });
});
