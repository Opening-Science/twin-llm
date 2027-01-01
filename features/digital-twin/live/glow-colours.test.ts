import { expect, test } from "bun:test";

import { BRAND_PALETTE } from "../twin-palette";
import { glowColours } from "./live-conditioning";

test("the 3D heart glows in the heart's area colour, breathing in chart-1", () => {
  for (const palette of Object.values(BRAND_PALETTE)) {
    const glow = glowColours(palette);
    expect(`#${glow.pulse.getHexString()}`).toBe(palette["area-heart"].toLowerCase());
    expect(`#${glow.hrv.getHexString()}`).toBe(palette["area-heart"].toLowerCase());
    expect(`#${glow.breath.getHexString()}`).toBe(palette["chart-1"].toLowerCase());
  }
});
