import { type AnimationClip, type KeyframeTrack, type Object3D, Vector3 } from "three";

const SAMPLE_HZ = 60;
const MIN_ROUTE_LENGTH = 0.02;
/** Spacing of the network's vertices along each route, in metres. */
const VERTEX_SPACING = 0.01;
/** Routes closer than this, in metres, meet at a junction. */
const JUNCTION_DISTANCE = 0.03;
/** Routes within this of an origin get a spoke from it, in metres. */
const ORIGIN_REACH = 0.12;
/**
 * Near the origin particles sit this much closer than in the authored flow,
 * and the gap widens with distance until it is this many times wider.
 */
const ORIGIN_CROWDING = 0.85;
const FAR_THINNING = 2.5;
/** Distance over which the spacing grows from crowded to authored, in metres. */
const THINNING_DISTANCE = 0.4;
/** Share of the thinning over which a particle fades out. */
const THIN_FADE = 0.15;
/**
 * Slots on segments starting this close to the origin, in metres, can be part
 * of the burst that always shows, so even a low reading marks the organ.
 */
export const NEAR_ORIGIN = 0.1;
/** Within this of the origin, in metres, particles are larger and brighter. */
const HEAT_DISTANCE = 0.2;
/** How much larger a particle is at the origin itself. */
const ORIGIN_BOOST = 0.3;
/** Distance over which a particle grows where it appears and shrinks where it leaves. */
const RAMP_DISTANCE = 0.03;

export type VesselRoute = Readonly<{
  points: readonly Vector3[];
  /** Arc length at each point, from 0 to the route's length. */
  lengths: readonly number[];
  /** The authored particle scale on this route. */
  scale: number;
  /** The authored speed along the route, metres per second. */
  speed: number;
}>;

/**
 * A stretch of the network leading away from an origin, between junctions.
 * Particles enter it at its start and leave it at its end.
 */
export type OutwardSegment = Readonly<{
  route: VesselRoute;
  /** Distance from the origin to the segment's start, along the network. */
  offset: number;
  /** Particles appear at the start: it follows a gap, not a vessel. */
  fadeIn: boolean;
  /** Particles leave at the end: no vessel continues from it. */
  fadeOut: boolean;
}>;

function sampleTrack(track: KeyframeTrack, time: number): number[] {
  const { times, values } = track;
  const size = track.getValueSize();
  let hi = 0;
  while (hi < times.length && times[hi]! < time) hi++;
  if (hi === 0 || hi === times.length) {
    const key = hi === 0 ? 0 : times.length - 1;
    return Array.from(values.subarray(key * size, (key + 1) * size));
  }
  const lo = hi - 1;
  const span = times[hi]! - times[lo]!;
  const t = span > 0 ? (time - times[lo]!) / span : 0;
  return Array.from({ length: size }, (_, i) => {
    const a = values[lo * size + i]!;
    return a + (values[hi * size + i]! - a) * t;
  });
}

/**
 * One lap of each authored route: the longest stretch a particle stays
 * visible, so the jump back to the route's entry, made while hidden, is left out.
 */
export function extractVesselRoutes(
  nodes: readonly Object3D[],
  clip: AnimationClip,
): VesselRoute[] {
  const representatives = new Map<string, Object3D>();
  for (const node of nodes) {
    const route: unknown = node.userData.route;
    const key = typeof route === "string" ? route : node.name;
    const current = representatives.get(key);
    if (!current || node.userData.glucosePhaseIndex === 0) representatives.set(key, node);
  }
  const routes: VesselRoute[] = [];
  const samples = Math.max(2, Math.round(clip.duration * SAMPLE_HZ));
  for (const node of representatives.values()) {
    const position = clip.tracks.find(({ name }) => name === `${node.name}.position`);
    if (!position) continue;
    const scaleTrack = clip.tracks.find(({ name }) => name === `${node.name}.scale`);
    const points: Vector3[] = [];
    const scales: number[] = [];
    for (let i = 0; i < samples; i++) {
      const time = (i / samples) * clip.duration;
      points.push(new Vector3().fromArray(sampleTrack(position, time)));
      scales.push(scaleTrack ? sampleTrack(scaleTrack, time)[0]! : node.scale.x);
    }
    const hidden = scales.findIndex((scale) => scale <= 0);
    let best: number[] = [];
    if (hidden === -1) best = points.map((_, i) => i);
    else {
      let run: number[] = [];
      for (let step = 1; step <= samples; step++) {
        const i = (hidden + step) % samples;
        if (scales[i]! > 0) run.push(i);
        else {
          if (run.length > best.length) best = run;
          run = [];
        }
      }
    }
    if (best.length < 2) continue;
    const lap = best.map((i) => points[i]!);
    const lengths = [0];
    for (let i = 1; i < lap.length; i++)
      lengths.push(lengths[i - 1]! + lap[i]!.distanceTo(lap[i - 1]!));
    const length = lengths.at(-1)!;
    if (length < MIN_ROUTE_LENGTH) continue;
    routes.push({
      points: lap,
      lengths,
      scale: Math.max(...best.map((i) => scales[i]!)),
      speed: length / (best.length / SAMPLE_HZ),
    });
  }
  return routes;
}

export function pointOnRoute(route: VesselRoute, at: number, out: Vector3) {
  const { points, lengths } = route;
  let hi = 1;
  while (hi < lengths.length - 1 && lengths[hi]! < at) hi++;
  const span = lengths[hi]! - lengths[hi - 1]!;
  const t = span > 0 ? Math.min(1, Math.max(0, (at - lengths[hi - 1]!) / span)) : 0;
  return out.lerpVectors(points[hi - 1]!, points[hi]!, t);
}

const polyline = (points: readonly Vector3[]) => {
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(lengths[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
  return lengths;
};

type Edge = Readonly<{ to: number; gap: boolean }>;

/**
 * The authored routes as one network spreading out from an origin. Routes
 * that touch meet at junctions; the separate pieces, and the origin itself,
 * are joined across their shortest gaps, where particles are hidden. From the
 * origin the network is a tree of shortest paths, cut at its junctions into
 * segments that each lead outwards.
 */
export function outwardSegments(
  routes: readonly VesselRoute[],
  origin: Readonly<{ x: number; y: number; z: number }>,
): OutwardSegment[] {
  if (routes.length === 0) return [];
  const positions = [new Vector3(origin.x, origin.y, origin.z)];
  const owners: (VesselRoute | null)[] = [null];
  const edges: Edge[][] = [[]];
  const parent = [0];
  const find = (v: number): number => {
    let root = v;
    while (parent[root] !== root) root = parent[root]!;
    return root;
  };
  const link = (a: number, b: number, gap: boolean) => {
    edges[a]!.push({ to: b, gap });
    edges[b]!.push({ to: a, gap });
    parent[find(a)] = find(b);
  };
  for (const route of routes) {
    const length = route.lengths.at(-1)!;
    const count = Math.max(1, Math.ceil(length / VERTEX_SPACING));
    for (let i = 0; i <= count; i++) {
      const v = positions.length;
      positions.push(pointOnRoute(route, (i / count) * length, new Vector3()));
      owners.push(route);
      edges.push([]);
      parent.push(v);
      if (i > 0) link(v - 1, v, false);
    }
  }
  const size = positions.length;
  const pairs: { a: number; b: number; distance: number }[] = [];
  for (let a = 1; a < size; a++) {
    for (let b = a + 1; b < size; b++) {
      if (owners[a] === owners[b]) continue;
      const distance = positions[a]!.distanceTo(positions[b]!);
      if (distance < JUNCTION_DISTANCE) link(a, b, false);
    }
  }
  // Spokes from the organ itself to every route near it, so particles are seen
  // leaving the organ, not only appearing on the nearest vessel.
  const spokes = new Map<VesselRoute, { v: number; distance: number }>();
  for (let v = 1; v < size; v++) {
    const distance = positions[v]!.distanceTo(positions[0]!);
    const best = spokes.get(owners[v]!);
    if (!best || distance < best.distance) spokes.set(owners[v]!, { v, distance });
  }
  const closest = Math.min(...[...spokes.values()].map(({ distance }) => distance));
  for (const { v, distance } of spokes.values())
    if (distance <= Math.max(ORIGIN_REACH, closest)) link(0, v, false);
  // Join the remaining pieces across their shortest gaps (a minimum spanning tree).
  for (let a = 0; a < size; a++) {
    for (let b = a + 1; b < size; b++) {
      if (find(a) !== find(b))
        pairs.push({ a, b, distance: positions[a]!.distanceTo(positions[b]!) });
    }
  }
  pairs.sort((x, y) => x.distance - y.distance);
  for (const { a, b } of pairs) if (find(a) !== find(b)) link(a, b, true);

  const distance = new Array<number>(size).fill(Infinity);
  const previous = new Array<number>(size).fill(-1);
  const gapBefore = new Array<boolean>(size).fill(false);
  const done = new Array<boolean>(size).fill(false);
  distance[0] = 0;
  for (let step = 0; step < size; step++) {
    let v = -1;
    for (let i = 0; i < size; i++)
      if (!done[i] && (v === -1 || distance[i]! < distance[v]!)) v = i;
    if (v === -1 || distance[v] === Infinity) break;
    done[v] = true;
    for (const { to, gap } of edges[v]!) {
      const through = distance[v]! + positions[v]!.distanceTo(positions[to]!);
      if (through < distance[to]!) {
        distance[to] = through;
        previous[to] = v;
        gapBefore[to] = gap;
      }
    }
  }
  const children = positions.map((): number[] => []);
  for (let v = 1; v < size; v++) if (previous[v]! >= 0) children[previous[v]!]!.push(v);

  const speeds = routes.map(({ speed }) => speed).sort((a, b) => a - b);
  const speed = speeds[Math.floor(speeds.length / 2)]!;
  const segments: OutwardSegment[] = [];
  const starts = [0];
  while (starts.length > 0) {
    const start = starts.pop()!;
    for (const first of children[start]!) {
      const gap = gapBefore[first]!;
      const chain = [start, first];
      let end = first;
      while (children[end]!.length === 1 && gapBefore[children[end]![0]!] === gap) {
        end = children[end]![0]!;
        chain.push(end);
      }
      starts.push(end);
      if (gap) continue;
      const points = chain.map((v) => positions[v]!);
      const lengths = polyline(points);
      if (lengths.at(-1)! <= 0) continue;
      segments.push({
        route: {
          points,
          lengths,
          scale: (owners[first] ?? owners[chain.at(-1)!]!).scale,
          speed,
        },
        offset: distance[start]!,
        fadeIn: start === 0 || gapBefore[start]!,
        fadeOut: children[end]!.every((child) => gapBefore[child]),
      });
    }
  }
  return segments;
}

/** Spacing of the authored flow: its route length per particle, in metres. */
export const authoredSpacing = (routes: readonly VesselRoute[], particles: number) =>
  routes.reduce((sum, { lengths }) => sum + lengths.at(-1)!, 0) / Math.max(1, particles);

/** 0, ½, ¼, ¾…: sorting by it spreads any prefix of a sequence evenly. */
function spread(index: number) {
  let result = 0;
  for (let bit = 0.5, n = index; n > 0; bit /= 2, n >>= 1) if (n & 1) result += bit;
  return result;
}

export type OutwardSlot = Readonly<{
  segment: OutwardSegment;
  phase: number;
  /** In [0, 1): the higher, the sooner the particle fades as the flow thins. */
  thinning: number;
  /** Part of the burst near the origin, which always shows. */
  burst: boolean;
}>;

/** How far apart particles sit at `distance` from the origin, as a share of the authored spacing. */
const spacingAt = (distance: number) =>
  ORIGIN_CROWDING +
  (FAR_THINNING - ORIGIN_CROWDING) * Math.min(1, distance / THINNING_DISTANCE) ** 0.7;

/**
 * The places a particle can take along each segment, as crowded as the
 * segment's start. As particles move away from the origin some of them fade,
 * so the flow thins out and is seen to start there. A `burstShare` of the
 * slots near the origin come first, as a burst that always shows; the rest,
 * near and far alike, are ordered so that any visible share of them is spread
 * over the network in the same proportions.
 */
export function outwardSlots(
  segments: readonly OutwardSegment[],
  spacing: number,
  limit: number,
  burstShare = 0,
): OutwardSlot[] {
  const candidates = segments.flatMap((segment, index) => {
    const length = segment.route.lengths.at(-1)!;
    const count = Math.round(length / (spacing * spacingAt(segment.offset)));
    // A fixed shift per segment keeps their turns apart in the order.
    const shift = (index * 0.618_034) % 1;
    const lanes = Array.from({ length: count }, (_, lane) => lane).sort(
      (a, b) => spread(a) - spread(b),
    );
    return lanes.map((lane, rank) => ({
      segment,
      phase: lane / count,
      thinning: (lane * 0.618_034 + shift) % 1,
      order: (rank + shift) / count,
      burst: false,
    }));
  });
  candidates.sort((a, b) => a.order - b.order);
  const near = candidates.filter(({ segment }) => segment.offset < NEAR_ORIGIN);
  for (const candidate of near.slice(0, Math.round(burstShare * near.length)))
    candidate.burst = true;
  return candidates
    .sort((a, b) => Number(b.burst) - Number(a.burst) || a.order - b.order)
    .slice(0, limit)
    .map(({ segment, phase, thinning, burst }) => ({ segment, phase, thinning, burst }));
}

/** Where along its segment the particle in `slot` is at `time`, in [0, 1). */
function progress({ segment, phase }: OutwardSlot, time: number) {
  const length = segment.route.lengths.at(-1)!;
  const travelled = (time * segment.route.speed - segment.offset) / length + phase;
  return travelled - Math.floor(travelled);
}

/** How far the particle in `slot` has travelled from the origin at `time`, in metres. */
export const outwardDistance = (slot: OutwardSlot, time: number) =>
  slot.segment.offset + progress(slot, time) * slot.segment.route.lengths.at(-1)!;

/** 1 at the origin, falling to 0 at `HEAT_DISTANCE`: how hot a particle there looks. */
export const originHeat = (distance: number) => Math.max(0, 1 - distance / HEAT_DISTANCE);

/**
 * Where the particle in `slot` is at `time`; returns its scale. Particles keep
 * their spacing from the origin, so they run on across junctions, and are
 * larger close to it.
 */
export function outwardParticle(slot: OutwardSlot, time: number, position: Vector3) {
  const { segment, thinning } = slot;
  const { route, offset, fadeIn, fadeOut } = segment;
  const length = route.lengths.at(-1)!;
  const u = progress(slot, time);
  pointOnRoute(route, u * length, position);
  const grow = fadeIn ? (u * length) / RAMP_DISTANCE : 1;
  const shrink = fadeOut ? ((1 - u) * length) / RAMP_DISTANCE : 1;
  const kept = spacingAt(offset) / spacingAt(offset + u * length);
  const thin = (kept - thinning) / THIN_FADE;
  const boost = 1 + ORIGIN_BOOST * originHeat(offset + u * length);
  return route.scale * boost * Math.max(0, Math.min(1, grow, shrink, thin));
}
