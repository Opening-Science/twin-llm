/**
 * Host CLI: how well the still demo bodies stand over the anatomy drawn in
 * them, for the tables in packages/anatomy/stance-arms.md.
 *
 * Usage (from repo root, after `bun run anatomy:fetch`):
 *   bun run anatomy:measure-still-bodies
 *
 * Places the atlas as the phone apps do (one scale from height, feet on the
 * floor, box centres aligned, no bending) in the earlier still body, the body
 * with only its hips turned, and the exported body. Prints the ankles, the
 * way the feet point, and the vessel points outside the skin. Reads the pinned
 * files and writes nothing.
 */
import { readFile } from "node:fs/promises";

import { type Mesh } from "three";

import { classifyAtlasNode } from "../../packages/anatomy/atlas-nodes";
import { groupKey, normaliseGroup } from "../../packages/anatomy/hra-groups";
import { type AtlasId, ATLASES } from "../../packages/anatomy/manifest";
import {
  atlasFilePath,
  demoBodyFilePath,
  resolveAnatomyDir,
  riggedBodyFilePath,
} from "../../packages/anatomy/paths";
import { ankleCentres, ankleSpread } from "../../packages/anatomy/stance";

import { fittedVessels } from "./bake-fitted-vessels";
import { drawnPoints, onlyMesh, parseGlb, trianglesOf } from "./body-mesh";
import { exportStillBody, STILL_BODIES } from "./export-still-bodies";
import { insideSkin } from "./inside-skin";

type Part = Readonly<{ kind: "bone" | "vessel" | "organ"; points: Float64Array }>;
type Box = Readonly<{ low: readonly number[]; high: readonly number[] }>;

/** HRA groups the apps leave out besides the website's: the donor's glands, and vessels they replace. */
const LEFT_OUT = new Set(["mammarygland", "bloodvasculature"]);

const partOf = (id: AtlasId, mesh: Mesh): Part[] => {
  const extras = { ...mesh.parent?.userData, ...mesh.userData };
  const name = typeof extras.name === "string" ? extras.name : mesh.name;
  const { scheme } = ATLASES[id];
  const found = classifyAtlasNode(scheme, extras, name);
  if (found.kind !== "layer" || found.layer === "muscle") return [];
  const key = groupKey(extras, name);
  if (key && LEFT_OUT.has(normaliseGroup(key))) return [];
  const points = drawnPoints(mesh);
  if (found.layer === "skeleton") return [{ kind: "bone", points }];
  const vessel = scheme === "bodyparts3d" && found.system === "cardiovascular";
  return [{ kind: vessel ? "vessel" : "organ", points }];
};

/** The parts the phone apps draw inside a body; HRA female gets BodyParts3D's vessels. */
export const shownParts = async (dir: string, id: AtlasId): Promise<Part[]> => {
  const bytes = await readFile(atlasFilePath(dir, id));
  const parts: Part[] = [];
  (await parseGlb(bytes)).traverse((node) => {
    if ((node as Mesh).isMesh) parts.push(...partOf(id, node as Mesh));
  });
  if (id !== "hra-f") return parts;
  const vessels = await fittedVessels(
    bytes,
    await readFile(atlasFilePath(dir, "bodyparts3d")),
  );
  const position = vessels.geometry.getAttribute("position");
  return [...parts, { kind: "vessel", points: Float64Array.from(position.array) }];
};

const boxOf = (lists: readonly Float64Array[]): Box => {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const points of lists) {
    points.forEach((value, i) => {
      low[i % 3] = Math.min(low[i % 3], value);
      high[i % 3] = Math.max(high[i % 3], value);
    });
  }
  return { low, high };
};

/** The atlas in the body's place, as the apps' own fit puts it. */
const placed = (parts: readonly Part[], skin: Box): Part[] => {
  const atlas = boxOf(parts.map((part) => part.points));
  const scale = (skin.high[1] - skin.low[1]) / (atlas.high[1] - atlas.low[1]);
  const move = [0, 1, 2].map((axis) =>
    axis === 1
      ? skin.low[1] - scale * atlas.low[1]
      : (skin.low[axis] +
          skin.high[axis] -
          scale * (atlas.low[axis] + atlas.high[axis])) /
        2,
  );
  return parts.map(({ kind, points }) => ({
    kind,
    points: points.map((value, i) => value * scale + move[i % 3]),
  }));
};

type Vertex = readonly [number, number, number];

const verticesOf = (lists: readonly Float64Array[]): Vertex[] =>
  lists.flatMap((points) =>
    Array.from({ length: points.length / 3 }, (_, i): Vertex => [
      points[i * 3],
      points[i * 3 + 1],
      points[i * 3 + 2],
    ]),
  );

const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * One foot from its points near the floor: how far it turns out (degrees),
 * from the middle of its back third to the middle of its front third, and how
 * far its front third is from the body's midline (metres).
 */
export const footLine = (
  vertices: readonly Vertex[],
  side: 1 | -1,
): Readonly<{ outDeg: number; toe: number }> => {
  const foot = vertices.filter(([x]) => x * side > 0);
  const depths = foot.map(([, , z]) => z).toSorted((a, b) => a - b);
  // The outermost hundredth is left out, so a stray point does not set the length.
  const back = depths[Math.floor(depths.length * 0.01)];
  const front = depths[Math.floor(depths.length * 0.99)];
  const third = (front - back) / 3;
  const heel = foot.filter(([, , z]) => z < back + third);
  const toes = foot.filter(([, , z]) => z > front - third);
  const across = (part: readonly Vertex[]) => side * mean(part.map(([x]) => x));
  const along = (part: readonly Vertex[]) => mean(part.map(([, , z]) => z));
  return {
    outDeg:
      (Math.atan2(across(toes) - across(heel), along(toes) - along(heel)) * 180) /
      Math.PI,
    toe: across(toes),
  };
};

const REGIONS = ["hands", "arms", "legs", "feet", "trunk"] as const;
type Region = (typeof REGIONS)[number];

/** Where a point is, from its height and its distance from the midline, both over body height. */
const regionOf = (up: number, out: number): Region => {
  if (up < 0.06) return "feet";
  if (up > 0.35 && up < 0.52 && out > 0.125) return "hands";
  if (up < 0.45) return "legs";
  return out > 0.115 ? "arms" : "trunk";
};

/** Every number the tables hold, as printable text by row name. */
export const measureBody = async (
  glb: Uint8Array,
  parts: readonly Part[],
): Promise<Record<string, string>> => {
  const mesh = onlyMesh(await parseGlb(glb));
  const points = drawnPoints(mesh);
  const box = boxOf([points]);
  const height = box.high[1];
  const midX = (box.low[0] + box.high[0]) / 2;
  const fitted = placed(parts, box);
  const ofKind = (kind: Part["kind"]) =>
    fitted.filter((part) => part.kind === kind).map((part) => part.points);
  const sources = { skin: [points], bones: ofKind("bone"), vessels: ofKind("vessel") };

  const rows: Record<string, string> = {};
  for (const [name, lists] of Object.entries(sources)) {
    const spread = ankleSpread(
      ankleCentres(
        // The scan frame: z up, y back.
        verticesOf(lists).map(([x, y, z]) => ({ x, y: -z, z: y })),
        { floorZ: 0, height, midX },
      ),
    );
    rows[`Ankles apart, ${name}`] =
      spread === null ? "–" : `${(spread * 100).toFixed(1)} cm`;
  }
  // HRA has no foot bones, so the vessels say which way the atlas's feet point.
  for (const name of ["skin", "vessels"] as const) {
    const low = verticesOf(sources[name])
      .filter(([, y]) => y < 0.04 * height)
      .map(([x, y, z]): Vertex => [x - midX, y, z]);
    const feet = [footLine(low, 1), footLine(low, -1)];
    rows[`Feet turned out, ${name}`] =
      `${mean(feet.map((foot) => foot.outDeg)).toFixed(1)}°`;
    rows[`Toes from the midline, ${name}`] =
      `${(mean(feet.map((foot) => foot.toe)) * 100).toFixed(1)} cm`;
  }

  const inside = insideSkin({ points, triangles: trianglesOf(mesh) });
  const count = Object.fromEntries(
    REGIONS.map((region) => [region, { all: 0, out: 0 }]),
  ) as Record<Region, { all: number; out: number }>;
  // Every third vessel point is enough: there are tens of thousands.
  for (const list of sources.vessels) {
    for (let i = 0; i < list.length; i += 9) {
      const [x, y, z] = [list[i], list[i + 1], list[i + 2]];
      const region = count[regionOf(y / height, Math.abs(x - midX) / height)];
      region.all += 1;
      if (!inside(x, y, z)) region.out += 1;
    }
  }
  for (const region of REGIONS) {
    const { all, out } = count[region];
    rows[`Vessel points outside the skin, ${region}`] =
      `${((100 * out) / all).toFixed(1)} %`;
  }
  return rows;
};

const main = async () => {
  const dir = resolveAnatomyDir(process.env.ANATOMY_DATA_DIR, process.cwd());
  for (const body of STILL_BODIES) {
    const [rigged, still, parts] = await Promise.all([
      readFile(riggedBodyFilePath(dir, body.id)),
      readFile(demoBodyFilePath(dir, body.id)),
      shownParts(dir, body.atlas),
    ]);
    const states = {
      before: still,
      "hips only": await exportStillBody(
        { ...body, arms: [], hands: [], feet: [] },
        rigged,
        still,
      ),
      exported: await exportStillBody(body, rigged, still),
    };
    const measured = await Promise.all(
      Object.values(states).map((glb) => measureBody(glb, parts)),
    );
    console.log(`\n${body.id} on ${body.atlasName}: ${Object.keys(states).join(" | ")}`);
    for (const row of Object.keys(measured[0]))
      console.log(`${row.padEnd(38)} ${measured.map((rows) => rows[row]).join(" | ")}`);
  }
};

if ((import.meta as { main?: boolean }).main) await main();
