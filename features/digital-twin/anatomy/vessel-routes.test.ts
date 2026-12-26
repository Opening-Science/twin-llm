import { expect, test } from "bun:test";
import {
  AnimationClip,
  NumberKeyframeTrack,
  Object3D,
  Vector3,
  VectorKeyframeTrack,
} from "three";

import {
  extractVesselRoutes,
  NEAR_ORIGIN,
  type OutwardSegment,
  type OutwardSlot,
  originHeat,
  outwardParticle,
  outwardSegments,
  outwardSlots,
  pointOnRoute,
} from "./vessel-routes";

function particle(name: string, route: string, phase: number) {
  const node = new Object3D();
  node.name = name;
  node.userData = { route, glucosePhaseIndex: phase };
  return node;
}

// One lap along x from 0 to 1 m in 10 s, hidden for the last 2 s while it jumps back.
const lapTracks = (name: string, y: number, from = 0) => [
  new VectorKeyframeTrack(
    `${name}.position`,
    [0, 10, 12],
    [from, y, 0, from + 1, y, 0, from, y, 0],
  ),
  new VectorKeyframeTrack(
    `${name}.scale`,
    [0, 9.99, 10, 12],
    [0.001, 0.001, 0.001, 0.001, 0.001, 0.001, 0, 0, 0, 0, 0, 0],
  ),
];

test("a route is the visible lap of its phase-zero particle, without the jump back", () => {
  const nodes = [particle("a1", "a", 1), particle("a0", "a", 0)];
  const clip = new AnimationClip("GlucoseFlow", 12, [
    ...lapTracks("a0", 0),
    new NumberKeyframeTrack("unrelated.visible", [0], [1]),
  ]);
  const [route, ...rest] = extractVesselRoutes(nodes, clip);
  expect(rest).toEqual([]);
  expect(route!.points[0]!.x).toBeCloseTo(0, 1);
  expect(route!.points.at(-1)!.x).toBeCloseTo(1, 1);
  expect(route!.lengths.at(-1)).toBeCloseTo(1, 1);
  expect(route!.speed).toBeCloseTo(0.1, 2);
  expect(route!.scale).toBeCloseTo(0.001);
  expect(pointOnRoute(route!, 0.25, new Vector3()).x).toBeCloseTo(0.25, 1);
});

const length = (segment: OutwardSegment) => segment.route.lengths.at(-1)!;
const start = (segment: OutwardSegment) => segment.route.points[0]!;
const end = (segment: OutwardSegment) => segment.route.points.at(-1)!;

test("particles leave the origin both ways and cross gaps to reach every route", () => {
  const nodes = [particle("near0", "near", 0), particle("far0", "far", 0)];
  const routes = extractVesselRoutes(
    nodes,
    new AnimationClip("GlucoseFlow", 12, [
      ...lapTracks("near0", 0),
      ...lapTracks("far0", 1),
    ]),
  );
  const segments = outwardSegments(routes, { x: 0.4, y: 0.01, z: 0 });
  const total = segments.reduce((sum, segment) => sum + length(segment), 0);
  expect(total).toBeCloseTo(routes[0]!.lengths.at(-1)! + routes[1]!.lengths.at(-1)!, 1);

  // A short spoke from the organ meets the route, then the flow splits both ways.
  const spoke = segments.find(({ offset }) => offset === 0)!;
  expect(start(spoke).y).toBeCloseTo(0.01);
  expect(spoke.fadeIn).toBe(true);
  expect(spoke.fadeOut).toBe(false);
  const near = segments.filter((segment) => start(segment).y < 0.5 && segment !== spoke);
  expect(near).toHaveLength(2);
  for (const segment of near) {
    expect(start(segment).x).toBeCloseTo(0.4, 1);
    expect(segment.fadeIn).toBe(false);
    expect(segment.fadeOut).toBe(true);
  }
  expect(near.map((segment) => Math.sign(end(segment).x - 0.4)).sort()).toEqual([-1, 1]);

  // The far route is reached across the gap, so its particles appear there.
  const far = segments.filter((segment) => start(segment).y > 0.5);
  expect(far.length).toBeGreaterThan(0);
  expect(far.some(({ fadeIn }) => fadeIn)).toBe(true);
  expect(Math.min(...far.map(({ offset }) => offset))).toBeGreaterThan(0.9);
});

test("touching routes meet at a junction, so particles run on without fading", () => {
  const nodes = [particle("a0", "a", 0), particle("b0", "b", 0)];
  const routes = extractVesselRoutes(
    nodes,
    new AnimationClip("GlucoseFlow", 12, [
      ...lapTracks("a0", 0),
      // Starts where route a ends and runs on along x.
      ...lapTracks("b0", 0, 1),
    ]),
  );
  const segments = outwardSegments(routes, { x: 0, y: 0, z: 0 });
  expect(segments.filter(({ fadeIn }) => fadeIn)).toHaveLength(1);
  const last = segments.find((segment) => end(segment).x > 1.9)!;
  expect(last.fadeOut).toBe(true);
  expect(end(last).x).toBeCloseTo(2, 1);
  expect(last.offset + length(last)).toBeCloseTo(2, 1);
});

test("particles crowd at the origin and thin out as they move away from it", () => {
  const nodes = [particle("a0", "a", 0)];
  const routes = extractVesselRoutes(
    nodes,
    new AnimationClip("GlucoseFlow", 12, lapTracks("a0", 0)),
  );
  const segments = outwardSegments(routes, { x: 0, y: 0, z: 0 });
  const slots = outwardSlots(segments, 0.02, 180);
  const position = new Vector3();
  const xs = slots.flatMap((slot) =>
    outwardParticle(slot, 3, position) > 0 ? [position.x] : [],
  );
  const near = xs.filter((x) => x < 0.25).length;
  const far = xs.filter((x) => x > 0.75).length;
  expect(near).toBeGreaterThan(far);
  expect(far).toBeGreaterThan(0);
  expect(outwardSlots(segments, 0.02, 3)).toHaveLength(3);

  // A particle grows as it leaves the origin and moves away at the authored speed.
  const slot = slots.find(
    ({ segment, phase, thinning }) =>
      phase === 0 && thinning < 0.5 && segment.offset < 0.01,
  )!;
  const before = outwardParticle(slot, 0.1, position);
  const x = position.x;
  expect(outwardParticle(slot, 0.5, position)).toBeGreaterThan(before);
  expect(position.x - x).toBeCloseTo(0.4 * routes[0]!.speed, 2);
});

test("only the burst share of the slots near the origin comes first", () => {
  const nodes = [particle("near0", "near", 0), particle("far0", "far", 0)];
  const routes = extractVesselRoutes(
    nodes,
    new AnimationClip("GlucoseFlow", 12, [
      ...lapTracks("near0", 0),
      ...lapTracks("far0", 1),
    ]),
  );
  // The far route is reached across a 1 m gap.
  const segments = outwardSegments(routes, { x: 0.4, y: 0, z: 0 });
  const isNear = (slot: OutwardSlot) => slot.segment.offset < NEAR_ORIGIN;
  const slots = outwardSlots(segments, 0.02, 180, 0.25);
  const burst = slots.filter((slot) => slot.burst);
  expect(burst.length).toBe(Math.round(0.25 * slots.filter(isNear).length));
  expect(burst.every(isNear)).toBe(true);
  expect(slots.slice(0, burst.length).every((slot) => slot.burst)).toBe(true);
  // After the burst, near and far slots are mixed, so a low reading still reaches far.
  const next = slots.slice(burst.length, burst.length + 20);
  expect(next.some(isNear)).toBe(true);
  expect(next.some((slot) => !isNear(slot))).toBe(true);
  expect(outwardSlots(segments, 0.02, 180).some((slot) => slot.burst)).toBe(false);
  expect(originHeat(0)).toBe(1);
  expect(originHeat(1)).toBe(0);
});
