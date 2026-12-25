import { expect, test } from "bun:test";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, ShaderMaterial } from "three";

import { type AtlasOrganCue } from "../replay/replay-organ-cues";
import { createAtlasOrganEffects } from "./atlas-organ-effects";

function atlas(groups: readonly (string | null)[]) {
  const root = new Group();
  const parts = groups.map((group, index) => {
    const mesh = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), new MeshBasicMaterial());
    mesh.position.set(index * 0.3, 1, 0);
    root.add(mesh);
    return { mesh, group };
  });
  root.updateMatrixWorld(true);
  return { root, parts };
}

const gauge: AtlasOrganCue = {
  effect: "gauge",
  groups: ["liver"],
  color: "#F2D49B",
  intensity: 1,
  level: 0.5,
  low: 0.3,
  high: 0.7,
  label: "Sodium",
};
const ripple: AtlasOrganCue = {
  effect: "ripple",
  groups: ["liver"],
  color: "#E6D6FF",
  intensity: 1,
  at: 1,
  label: "ALT",
};
const overlaysOf = (mesh: Mesh) =>
  mesh.children.filter(
    (child): child is Mesh =>
      child instanceof Mesh && child.material instanceof ShaderMaterial,
  );
const run = (effects: ReturnType<typeof createAtlasOrganEffects>, frames: number) => {
  let animating = false;
  for (let i = 0; i < frames; i += 1) animating = effects.frame(0.1, true, false);
  return animating;
};

test("a cue draws on its organ's meshes, fades in, and leaves nothing behind when removed", () => {
  const { root, parts } = atlas(["liver", "kidney"]);
  const effects = createAtlasOrganEffects(root, parts);
  effects.setCues([gauge]);
  const [liver, kidney] = parts;
  expect(overlaysOf(liver!.mesh)).toHaveLength(1);
  expect(overlaysOf(kidney!.mesh)).toHaveLength(0);
  expect(effects.frame(0.1, false, false)).toBe(true);
  expect(run(effects, 10)).toBe(false);
  effects.setCues([]);
  run(effects, 10);
  expect(overlaysOf(liver!.mesh)).toHaveLength(0);
  expect(effects.active).toEqual([]);
});

test("an atlas without organ groups draws nothing rather than light a neighbour", () => {
  const { root, parts } = atlas([null, null]);
  const effects = createAtlasOrganEffects(root, parts);
  effects.setCues([gauge, ripple]);
  expect(effects.active).toEqual([]);
  expect(parts.every(({ mesh }) => overlaysOf(mesh).length === 0)).toBe(true);
});

test("a ripple rings once per sample, even when other cues change while it holds", () => {
  const { root, parts } = atlas(["liver"]);
  const effects = createAtlasOrganEffects(root, parts);
  effects.setCues([ripple]);
  expect(run(effects, 5)).toBe(true);
  run(effects, 30);
  expect(effects.active).toEqual([]);
  // Another chart's cue arrives while the sample's window still holds: no second ring.
  effects.setCues([ripple, gauge]);
  expect(effects.active).toEqual(["gauge|liver"]);
  // Seeking away and back rings it again.
  effects.setCues([]);
  effects.setCues([ripple]);
  expect(effects.active).toContain("ripple|liver|1");
});

test("two charts sampled together ring once; the first gauge on an organ wins", () => {
  const { root, parts } = atlas(["liver"]);
  const effects = createAtlasOrganEffects(root, parts);
  effects.setCues([ripple, { ...ripple, label: "GGT" }, gauge, { ...gauge, level: 0.9 }]);
  expect(effects.active).toHaveLength(2);
  expect(overlaysOf(parts[0]!.mesh)).toHaveLength(2);
});

test("reduced motion: no ring or movement, a steady light while the cue holds", () => {
  const { root, parts } = atlas(["liver"]);
  const effects = createAtlasOrganEffects(root, parts);
  effects.setCues([ripple, { ...gauge, effect: "sweep" }]);
  expect(effects.frame(0.1, true, true)).toBe(false);
  expect(effects.active).toHaveLength(2);
  effects.setCues([]);
  effects.frame(0.1, true, true);
  expect(effects.active).toEqual([]);
});

test("sweeps and wavefronts move only while the replay plays", () => {
  const { root, parts } = atlas(["liver", "bloodvasculature"]);
  const effects = createAtlasOrganEffects(root, parts);
  effects.setCues([
    { ...gauge, effect: "sweep" },
    {
      ...gauge,
      effect: "wave",
      groups: ["bloodvasculature"],
      from: "liver",
      direction: "in",
    },
  ]);
  run(effects, 5);
  expect(effects.frame(0.1, false, false)).toBe(false);
  expect(effects.frame(0.1, true, false)).toBe(true);
  effects.dispose();
  expect(parts.every(({ mesh }) => overlaysOf(mesh).length === 0)).toBe(true);
});

test("organs are measured when the effects are made: one still moving later keeps its resting place", () => {
  const { root, parts } = atlas(["liver"]);
  const effects = createAtlasOrganEffects(root, parts);
  const [liver] = parts;
  // Taken apart and coming back together: the organ is elsewhere at the first cue.
  liver!.mesh.position.set(2, 3, 1);
  root.updateMatrixWorld(true);
  effects.setCues([gauge]);
  const [overlay] = overlaysOf(liver!.mesh);
  const uniforms = (overlay!.material as ShaderMaterial).uniforms;
  // The resting box runs from y 0.9 to 1.1: the reading halfway, at 1.0.
  expect(uniforms.uLevel!.value).toBeCloseTo(1);
  effects.dispose();
});

test("Your Day makes the organ effects when the atlas is ready, not at the first cue", async () => {
  const source = await Bun.file(new URL("./anatomy-layers.tsx", import.meta.url)).text();
  const made = source.indexOf("organEffects.current = createAtlasOrganEffects(");
  const ready = source.lastIndexOf("if (!ready || !organEffectsOn) return;", made);
  expect(made).toBeGreaterThan(0);
  expect(ready).toBeGreaterThan(0);
  expect(made - ready).toBeLessThan(400);
  expect(source).not.toContain("??= createAtlasOrganEffects(");
});
