/**
 * Made-up walks on real Zürich streets, for the offline map prototype.
 *
 * Reads the street lines from the local map (data/maps/zurich.pmtiles, never
 * the network), builds a walking network from them, and joins waypoints on a
 * circle around Hottingen by shortest paths, so each loop follows real
 * streets and paths. Nobody walked these: they are synthetic.
 *
 * The coordinates come from OpenStreetMap, so the output is derived from
 * OpenStreetMap data © OpenStreetMap contributors, under the ODbL.
 *
 *   bun run scripts/make-zurich-street-walks.ts
 */
import { open } from "node:fs/promises";
import { writeFile } from "node:fs/promises";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { PMTiles, type RangeResponse, type Source } from "pmtiles";

const MAP = "data/maps/zurich.pmtiles";
const ZOOM = 15;
const START = { lat: 47.37, lon: 8.556 };
/** Walking kinds in the Protomaps roads layer; highways are left out. */
const WALKABLE = new Set(["minor_road", "path", "other", "major_road"]);
/**
 * Pavements and crossings run a few metres beside the street they belong to,
 * so a loop on them looks off the drawn street. The street itself is taken.
 */
const BESIDE_STREET = new Set(["sidewalk", "crossing"]);
const TARGETS_KM = [2, 3.5, 4.5, 5.5, 6.5];
const WAYPOINTS = 7;

class FileSource implements Source {
  constructor(private readonly path: string) {}
  getKey() {
    return this.path;
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const file = await open(this.path, "r");
    try {
      const buffer = Buffer.alloc(length);
      await file.read(buffer, 0, length, offset);
      return { data: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + length) };
    } finally {
      await file.close();
    }
  }
}

type LatLon = { lat: number; lon: number };
const EARTH_M = 6_371_008.8;
const rad = (d: number) => (d * Math.PI) / 180;
const metres = (a: LatLon, b: LatLon) => {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
};
const tileX = (lon: number) => Math.floor(((lon + 180) / 360) * 2 ** ZOOM);
const tileY = (lat: number) =>
  Math.floor(
    ((1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2) *
      2 ** ZOOM,
  );
const toLatLon = (
  x: number,
  y: number,
  tx: number,
  ty: number,
  extent: number,
): LatLon => {
  const n = 2 ** ZOOM;
  const lon = ((tx + x / extent) / n) * 360 - 180;
  const merc = Math.PI * (1 - (2 * (ty + y / extent)) / n);
  return { lat: (Math.atan(Math.sinh(merc)) * 180) / Math.PI, lon };
};

/** Nodes snapped to about a metre, so lines meeting at a corner share one. */
const keyOf = (p: LatLon) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;

const network = async () => {
  const archive = new PMTiles(new FileSource(MAP));
  const nodes = new Map<string, LatLon>();
  const edges = new Map<string, Map<string, number>>();
  const link = (a: LatLon, b: LatLon) => {
    const ka = keyOf(a);
    const kb = keyOf(b);
    if (ka === kb) return;
    nodes.set(ka, a);
    nodes.set(kb, b);
    const d = metres(a, b);
    if (!edges.has(ka)) edges.set(ka, new Map());
    if (!edges.has(kb)) edges.set(kb, new Map());
    edges.get(ka)!.set(kb, d);
    edges.get(kb)!.set(ka, d);
  };
  // The map merges each street into long lines, so streets that cross
  // mid-line share no point. Collect every segment in metres around the
  // start, then split segments where they cross or end on one another.
  const perDegLat = (Math.PI * EARTH_M) / 180;
  const perDegLon = perDegLat * Math.cos(rad(START.lat));
  const toXY = (p: LatLon) => ({
    x: (p.lon - START.lon) * perDegLon,
    y: (p.lat - START.lat) * perDegLat,
  });
  const toLL = (q: { x: number; y: number }): LatLon => ({
    lat: START.lat + q.y / perDegLat,
    lon: START.lon + q.x / perDegLon,
  });
  type XY = { x: number; y: number };
  const segments: { a: XY; b: XY; cuts: number[] }[] = [];
  const span = 0.02;
  for (
    let tx = tileX(START.lon - span * 1.5);
    tx <= tileX(START.lon + span * 1.5);
    tx++
  ) {
    for (let ty = tileY(START.lat + span); ty <= tileY(START.lat - span); ty++) {
      const tile = await archive.getZxy(ZOOM, tx, ty);
      if (!tile?.data) continue;
      const roads = new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers.roads;
      if (!roads) continue;
      for (let i = 0; i < roads.length; i++) {
        const feature = roads.feature(i);
        if (!WALKABLE.has(String(feature.properties.kind))) continue;
        if (BESIDE_STREET.has(String(feature.properties.kind_detail))) continue;
        for (const line of feature.loadGeometry()) {
          const points = line.map((p) => toXY(toLatLon(p.x, p.y, tx, ty, roads.extent)));
          for (let j = 1; j < points.length; j++) {
            segments.push({ a: points[j - 1]!, b: points[j]!, cuts: [0, 1] });
          }
        }
      }
    }
  }
  const CELL = 40;
  const grid = new Map<string, number[]>();
  segments.forEach((s, index) => {
    for (
      let cx = Math.floor(Math.min(s.a.x, s.b.x) / CELL);
      cx <= Math.floor(Math.max(s.a.x, s.b.x) / CELL);
      cx++
    ) {
      for (
        let cy = Math.floor(Math.min(s.a.y, s.b.y) / CELL);
        cy <= Math.floor(Math.max(s.a.y, s.b.y) / CELL);
        cy++
      ) {
        const key = `${cx},${cy}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key)!.push(index);
      }
    }
  });
  /** Where segment s, as 0..1 along it, comes within `near` metres of point p. */
  const along = (s: { a: XY; b: XY }, p: XY, near: number) => {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) return null;
    const t = ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / len2;
    if (t <= 0 || t >= 1) return null;
    const ex = s.a.x + t * dx - p.x;
    const ey = s.a.y + t * dy - p.y;
    return ex * ex + ey * ey <= near * near ? t : null;
  };
  for (const members of grid.values()) {
    for (let m = 0; m < members.length; m++) {
      for (let n = m + 1; n < members.length; n++) {
        const s = segments[members[m]!]!;
        const u = segments[members[n]!]!;
        const rx = s.b.x - s.a.x;
        const ry = s.b.y - s.a.y;
        const qx = u.b.x - u.a.x;
        const qy = u.b.y - u.a.y;
        const cross = rx * qy - ry * qx;
        if (cross !== 0) {
          const t = ((u.a.x - s.a.x) * qy - (u.a.y - s.a.y) * qx) / cross;
          const w = ((u.a.x - s.a.x) * ry - (u.a.y - s.a.y) * rx) / cross;
          if (t > 0 && t < 1 && w > 0 && w < 1) {
            s.cuts.push(t);
            u.cuts.push(w);
          }
        }
        // A street ending on another one (a T-junction) joins it there.
        for (const [line, end] of [
          [s, u.a],
          [s, u.b],
          [u, s.a],
          [u, s.b],
        ] as const) {
          const t = along(line, end, 3);
          if (t === null) continue;
          line.cuts.push(t);
          // Move the street's end onto the line, so both meet in one point.
          end.x = line.a.x + (line.b.x - line.a.x) * t;
          end.y = line.a.y + (line.b.y - line.a.y) * t;
        }
      }
    }
  }
  for (const s of segments) {
    const cuts = [...new Set(s.cuts)].sort((x, y) => x - y);
    for (let c = 1; c < cuts.length; c++) {
      const at = (t: number) =>
        toLL({ x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t });
      link(at(cuts[c - 1]!), at(cuts[c]!));
    }
  }
  // Keep the biggest connected piece, so every waypoint can reach the next.
  const seen = new Set<string>();
  let biggest = new Set<string>();
  for (const k of nodes.keys()) {
    if (seen.has(k)) continue;
    const piece = new Set<string>([k]);
    const stack = [k];
    seen.add(k);
    while (stack.length > 0) {
      for (const next of edges.get(stack.pop()!)?.keys() ?? []) {
        if (seen.has(next)) continue;
        seen.add(next);
        piece.add(next);
        stack.push(next);
      }
    }
    if (piece.size > biggest.size) biggest = piece;
  }
  for (const k of [...nodes.keys()]) if (!biggest.has(k)) nodes.delete(k);
  return { nodes, edges };
};

const nearest = (
  nodes: Map<string, LatLon>,
  edges: Map<string, Map<string, number>>,
  p: LatLon,
) => {
  let best = "";
  let bestD = Infinity;
  for (const [key, node] of nodes) {
    // Only street crossings, so no waypoint sits up a dead end.
    if ((edges.get(key)?.size ?? 0) < 3) continue;
    const d = metres(node, p);
    if (d < bestD) {
      best = key;
      bestD = d;
    }
  }
  return best;
};

const shortest = (
  edges: Map<string, Map<string, number>>,
  from: string,
  to: string,
  used: Set<string>,
) => {
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, string>();
  const queue = new Set<string>([from]);
  while (queue.size > 0) {
    let here = "";
    let hereD = Infinity;
    for (const key of queue) {
      const d = dist.get(key)!;
      if (d < hereD) {
        here = key;
        hereD = d;
      }
    }
    queue.delete(here);
    if (here === to) break;
    for (const [next, d] of edges.get(here) ?? []) {
      // Streets already walked cost more, so the loop comes back another way.
      const cost = hereD + d * (used.has(`${here}|${next}`) ? 4 : 1);
      if (cost < (dist.get(next) ?? Infinity)) {
        dist.set(next, cost);
        prev.set(next, here);
        queue.add(next);
      }
    }
  }
  const path = [to];
  while (path[0] !== from) {
    const before = prev.get(path[0]!);
    if (before === undefined) return null;
    path.unshift(before);
  }
  return path;
};

const loop = (
  nodes: Map<string, LatLon>,
  edges: Map<string, Map<string, number>>,
  radiusM: number,
) => {
  const perDegLat = (Math.PI * EARTH_M) / 180;
  const perDegLon = perDegLat * Math.cos(rad(START.lat));
  // The circle passes through the start; its centre lies to the north-east.
  const centre = {
    lat: START.lat + (radiusM * Math.SQRT1_2) / perDegLat,
    lon: START.lon + (radiusM * Math.SQRT1_2) / perDegLon,
  };
  const stops = Array.from({ length: WAYPOINTS }, (_, i) => {
    const angle = Math.PI * 1.25 + (2 * Math.PI * i) / WAYPOINTS;
    return nearest(nodes, edges, {
      lat: centre.lat + (radiusM * Math.sin(angle)) / perDegLat,
      lon: centre.lon + (radiusM * Math.cos(angle)) / perDegLon,
    });
  });
  const used = new Set<string>();
  const keys: string[] = [stops[0]!];
  for (let i = 0; i < stops.length; i++) {
    const path = shortest(edges, stops[i]!, stops[(i + 1) % stops.length]!, used);
    if (path === null) return null;
    for (let j = 1; j < path.length; j++) {
      used.add(`${path[j - 1]}|${path[j]}`);
      used.add(`${path[j]}|${path[j - 1]}`);
      keys.push(path[j]!);
    }
  }
  const points = keys.map((key) => nodes.get(key)!);
  const km =
    points.reduce((sum, p, i) => (i === 0 ? 0 : sum + metres(points[i - 1]!, p)), 0) /
    1000;
  return { points, km };
};

const main = async () => {
  const { nodes, edges } = await network();
  console.log(`network: ${nodes.size} connected points`);
  const walks = [];
  for (const target of TARGETS_KM) {
    // Find the circle size whose loop comes out closest to the target.
    let best: { points: LatLon[]; km: number } | null = null;
    for (let radius = 120; radius <= 1400; radius += 20) {
      const candidate = loop(nodes, edges, radius);
      if (candidate === null) continue;
      if (best === null || Math.abs(candidate.km - target) < Math.abs(best.km - target))
        best = candidate;
    }
    if (best === null) throw new Error(`no loop near ${target} km`);
    console.log(
      `target ${target} km → ${best.km.toFixed(2)} km, ${best.points.length} points`,
    );
    walks.push({
      km: Math.round(best.km * 100) / 100,
      points: best.points.map((p) => [
        Math.round(p.lat * 1e6) / 1e6,
        Math.round(p.lon * 1e6) / 1e6,
      ]),
    });
  }
  await writeFile(
    "features/digital-twin/recap/zurich-street-walks.json",
    `${JSON.stringify({
      note: "Made-up walks on real Zürich streets; nobody walked them. Derived from OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).",
      walks,
    })}\n`,
  );
  // The 2 km loop as a GPX test file, at walking pace, one point a few seconds.
  const first = walks[0]!;
  const start = Date.parse("2026-10-27T07:10:00Z");
  let elapsed = 0;
  const lines = first.points.map(([lat, lon], i) => {
    if (i > 0) {
      const [pLat, pLon] = first.points[i - 1]!;
      elapsed += metres({ lat: pLat!, lon: pLon! }, { lat: lat!, lon: lon! }) / 1.4;
    }
    const time = new Date(start + Math.round(elapsed) * 1000)
      .toISOString()
      .replace(".000", "");
    return `      <trkpt lat="${lat!.toFixed(6)}" lon="${lon!.toFixed(6)}"><time>${time}</time></trkpt>`;
  });
  await writeFile(
    "tests/fixtures/gpx/zurich-street-walk.gpx",
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<gpx version="1.1" creator="twin-llm synthetic fixture" xmlns="http://www.topografix.com/GPX/1/1">',
      "  <metadata><name>Made-up walk on Zürich streets</name>",
      "    <desc>Synthetic: nobody walked this. Derived from OpenStreetMap data © OpenStreetMap contributors, ODbL 1.0.</desc>",
      "  </metadata>",
      "  <trk>",
      "    <name>Hottingen loop</name>",
      "    <trkseg>",
      ...lines,
      "    </trkseg>",
      "  </trk>",
      "</gpx>",
      "",
    ].join("\n"),
  );
};

await main();
