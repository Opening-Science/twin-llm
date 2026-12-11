import { expect, test } from "bun:test";

import {
  HRA_TO_PARTICLE_FRAME,
  isParticleOrigin,
  PARTICLE_ORIGINS,
} from "./particle-origins";

test("origins are HRA organ centres placed with the same frame the organ shapes use", () => {
  const { scale, offset } = HRA_TO_PARTICLE_FRAME;
  // The heart's centre in hra-m.ao.glb.
  const heart = [0.019, 0.476, 0.038].map((value, axis) => value * scale + offset[axis]!);
  for (const [axis, value] of heart.entries())
    expect(value).toBeCloseTo(PARTICLE_ORIGINS.heart[axis]!, 2);
});

test("only known organs are origins", () => {
  expect(isParticleOrigin("liver")).toBe(true);
  expect(isParticleOrigin("toString")).toBe(false);
  expect(isParticleOrigin("skin")).toBe(false);
});
