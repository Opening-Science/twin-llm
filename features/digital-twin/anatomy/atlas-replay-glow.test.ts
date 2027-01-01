import { expect, test } from "bun:test";
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
} from "three";

import { createAtlasReplayGlow } from "./atlas-replay-glow";

const camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
camera.position.z = 5;

const red = { color: "#ff0000", intensity: 0.5 };
const blue = { color: "#0000ff", intensity: 0.8, system: "nervous" } as const;

test("places separate clouds behind winning visible anatomy without tinting its material", () => {
  const atlas = new Group();
  const brain = new Mesh(new BoxGeometry(0.3, 0.3, 0.2), new MeshStandardMaterial());
  brain.position.y = 1;
  const body = new Mesh(new BoxGeometry(0.8, 1, 0.3), new MeshStandardMaterial());
  atlas.add(brain, body);
  const glow = createAtlasReplayGlow(
    atlas,
    [
      { mesh: brain, system: "nervous" },
      { mesh: body, system: "unassigned" },
    ],
    [blue, red, { ...blue, color: "#00ff00" }],
  );
  expect(glow.frame(camera, 0, true, true)).toBe(false);
  const [whole, focused] = glow.clouds.map(({ material }) => material.uniforms);
  expect(whole.uTint.value.getHexString()).toBe("ff0000");
  expect(focused.uTint.value.getHexString()).toBe("0000ff");
  expect(focused.uCenter.value.y).toBeGreaterThan(whole.uCenter.value.y);
  expect(focused.uCenter.value.z).toBeLessThan(-5.15);
  // An oval that runs the body's length (the 1-unit body box), and a round halo for one system.
  expect(whole.uHalfSize.value.y).toBeCloseTo(0.6);
  expect(whole.uHalfSize.value.x).toBeCloseTo(0.8 * 0.75);
  expect(focused.uHalfSize.value.x).toBe(focused.uHalfSize.value.y);
  expect(brain.material.emissive.getHex()).toBe(0);
  expect(glow.clouds[0].material.depthWrite).toBe(false);
  expect(glow.clouds[0].renderOrder).toBeLessThan(0);
  brain.visible = false;
  glow.frame(camera, 0, false, false);
  expect(glow.clouds[1].visible).toBe(false);
  expect(glow.clouds[0].visible).toBe(true);
  glow.dispose();
});

test("a cue's groups keep its halo on them, not the rest of the system", () => {
  const atlas = new Group();
  const brain = new Mesh(new BoxGeometry(0.3, 0.3, 0.2), new MeshStandardMaterial());
  brain.position.y = 1;
  const spine = new Mesh(new BoxGeometry(0.1, 1.2, 0.1), new MeshStandardMaterial());
  spine.position.y = 0.2;
  const ungrouped = new Mesh(new BoxGeometry(0.1, 0.1, 0.1), new MeshStandardMaterial());
  ungrouped.position.y = -1;
  atlas.add(brain, spine, ungrouped);
  const rem = { ...blue, groups: ["allenbrain"] };
  const parts = [
    { mesh: brain, system: "nervous", group: "allenbrain" },
    { mesh: spine, system: "nervous", group: "spinalcord" },
  ] as const;
  const glow = createAtlasReplayGlow(atlas, parts, [rem]);
  glow.frame(camera, 0, false, true);
  expect(glow.clouds).toHaveLength(1);
  expect(glow.clouds[0].material.uniforms.uCenter.value.y).toBeCloseTo(1);
  glow.dispose();

  // BodyParts3D parts have no group: they follow the system.
  const bp3d = createAtlasReplayGlow(
    atlas,
    [...parts, { mesh: ungrouped, system: "nervous", group: null }],
    [rem],
  );
  bp3d.frame(camera, 0, false, true);
  // The brain (0.85 to 1.15) and the ungrouped part (-1.05 to -0.95); the spinal cord stays out.
  expect(bp3d.clouds[0].material.uniforms.uCenter.value.y).toBeCloseTo(0.05);
  bp3d.dispose();
});

test("an organ's halo shows over a stronger whole-body one, which keeps the rest", () => {
  const atlas = new Group();
  const heart = new Mesh(new BoxGeometry(0.2, 0.2, 0.2), new MeshStandardMaterial());
  heart.position.y = 0.5;
  const body = new Mesh(new BoxGeometry(0.8, 2, 0.3), new MeshStandardMaterial());
  atlas.add(heart, body);
  const sleep = { color: "#3550e0", intensity: 0.9 };
  const beat = {
    color: "#d285cb",
    intensity: 0.3,
    system: "cardiovascular",
    groups: ["heart"],
  } as const;
  const glow = createAtlasReplayGlow(
    atlas,
    [
      { mesh: heart, system: "cardiovascular", group: "heart" },
      { mesh: body, system: "unassigned" },
    ],
    [beat, sleep],
  );
  glow.frame(camera, 0, false, true);
  const drawn = [...glow.clouds].sort((a, b) => a.renderOrder - b.renderOrder);
  expect(
    drawn.map(({ material }) => material.uniforms.uTint.value.getHexString()),
  ).toEqual(["3550e0", "d285cb"]);
  expect(drawn[1].material.uniforms.uCenter.value.y).toBeCloseTo(0.5);
  glow.dispose();
});

test("cloud opacity pulses only while visible and playing", () => {
  const atlas = new Group();
  const mesh = new Mesh(new BoxGeometry());
  atlas.add(mesh);
  const glow = createAtlasReplayGlow(atlas, [{ mesh, system: "nervous" }], [red]);
  const opacity = glow.clouds[0].material.uniforms.uOpacity;
  glow.frame(camera, 0, false, true);
  expect(glow.frame(camera, 0, true, false)).toBe(true);
  const start = opacity.value;
  glow.frame(camera, 0.1, true, false);
  const advanced = opacity.value;
  expect(advanced).toBeGreaterThan(start);
  // Pausing holds the pulse; the ripple eases out over a few frames, then frames stop.
  const ripple = glow.clouds[0].material.uniforms.uRippleStrength;
  const rippling = ripple.value;
  expect(rippling).toBeGreaterThan(0);
  expect(glow.frame(camera, 0.1, false, false)).toBe(true);
  expect(opacity.value).toBe(advanced);
  expect(ripple.value).toBeLessThan(rippling);
  for (let frame = 0; frame < 10; frame++) glow.frame(camera, 0.1, false, false);
  expect(ripple.value).toBe(0);
  expect(glow.frame(camera, 0.1, false, false)).toBe(false);
  expect(opacity.value).toBe(advanced);
  expect(glow.frame(camera, 0.1, true, true)).toBe(false);
  expect(opacity.value).toBeGreaterThan(advanced);
  mesh.visible = false;
  expect(glow.frame(camera, 0.1, true, false)).toBe(false);
  expect(glow.clouds[0].visible).toBe(false);
  glow.dispose();
});

test("crossfades color and coverage while paused, then fades to off and releases the clouds", () => {
  const atlas = new Group();
  const mesh = new Mesh(new BoxGeometry());
  atlas.add(mesh);
  const glow = createAtlasReplayGlow(atlas, [{ mesh, system: "nervous" }], [red]);
  expect(glow.frame(camera, 0, false, true)).toBe(false);
  const [whole] = glow.clouds;
  glow.frame(camera, 0, false, false);
  const before = whole.material.uniforms.uOpacity.value;
  glow.setCues([blue]);
  const focused = glow.clouds[1];
  expect(glow.frame(camera, 10, false, false)).toBe(true);
  expect(whole.material.uniforms.uOpacity.value).toBe(before);
  expect(focused.material.uniforms.uOpacity.value).toBe(0);
  expect(glow.frame(camera, 0.1, false, false)).toBe(true);
  expect(whole.material.uniforms.uOpacity.value).toBeLessThan(before);
  expect(whole.material.uniforms.uOpacity.value).toBeGreaterThan(0);
  expect(focused.material.uniforms.uOpacity.value).toBeGreaterThan(0);
  for (let frame = 0; frame < 3; frame++) glow.frame(camera, 0.1, false, false);
  expect(glow.clouds).toEqual([focused]);
  expect(whole.parent).toBeNull();
  expect(glow.frame(camera, 0, false, false)).toBe(false);
  glow.setCues([]);
  expect(glow.frame(camera, 0, false, false)).toBe(true);
  expect(glow.frame(camera, 0.1, false, false)).toBe(true);
  expect(focused.visible).toBe(true);
  for (let frame = 0; frame < 3; frame++) glow.frame(camera, 0.1, false, false);
  expect(glow.clouds).toEqual([]);
  expect(glow.frame(camera, 0, false, false)).toBe(false);
  glow.dispose();
});

test("an interrupted fade resumes from the visible intensity and reduced motion snaps", () => {
  const atlas = new Group();
  const mesh = new Mesh(new BoxGeometry());
  atlas.add(mesh);
  const glow = createAtlasReplayGlow(atlas, [{ mesh, system: "nervous" }], [red]);
  glow.frame(camera, 0, false, false);
  glow.frame(camera, 0.1, false, false);
  const [cloud] = glow.clouds;
  const opacity = cloud.material.uniforms.uOpacity;
  const before = opacity.value;
  glow.setCues([{ ...red, intensity: 1 }]);
  expect(glow.clouds).toEqual([cloud]);
  glow.frame(camera, 0.1, false, false);
  expect(opacity.value).toBe(before);
  glow.frame(camera, 0.1, false, false);
  expect(opacity.value).toBeGreaterThan(before);
  glow.setCues([blue]);
  expect(glow.frame(camera, 0, false, true)).toBe(false);
  expect(glow.clouds).toHaveLength(1);
  expect(glow.clouds[0].material.uniforms.uOpacity.value).toBeCloseTo(0.8 * 0.87);
  glow.dispose();
});
