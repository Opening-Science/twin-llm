/**
 * Host CLI: the demo bodies standing like the anatomy they are drawn with, as
 * still files for apps that cannot pose a skeleton.
 *
 * Usage (from repo root, after `bun run anatomy:fetch`):
 *   bun run anatomy:export-still-bodies [folder]
 *
 * Poses the pinned rigged bodies: hips by `DEMO_STANCE`, arms by the angles
 * below (how the angles were found: packages/anatomy/stance-arms.md). Writes
 * them in the format of the pinned still bodies, whose triangles and shading
 * are copied byte for byte; only positions, placement and credit are new. The
 * default folder is `data/anatomy/still` (gitignored). Fails when a file is not
 * the one pinned here. The pins were made on macOS arm64; another machine's
 * float maths may differ in the last bits.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

import { MeshoptEncoder } from "meshoptimizer";
import {
  type Bone,
  Euler,
  type Mesh,
  type Object3D,
  Quaternion,
  type SkinnedMesh,
  Vector3,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

import {
  applyPose,
  bindRig,
  normaliseJointName,
} from "../../features/digital-twin/motion/rig-map";
import { stancePose } from "../../features/digital-twin/motion/stance-pose";
import { DEMO_BODIES, type DemoBodyId } from "../../packages/anatomy/demo-bodies";
import { type AtlasId } from "../../packages/anatomy/manifest";
import {
  demoBodyFilePath,
  resolveAnatomyDir,
  riggedBodyFilePath,
} from "../../packages/anatomy/paths";
import { DEMO_STANCE, DEMO_STANCE_MEASURED_ON } from "../../packages/anatomy/stance";

import { matchVertices } from "./match-vertices";

/**
 * Degrees about the body's axes: x to the subject's left, y up, z forward, for
 * the left arm; the right arm mirrors them (y and z change sign).
 */
type Turn = Readonly<{ bone: string; deg: readonly [number, number, number] }>;

type StillBody = Readonly<{
  id: DemoBodyId;
  atlas: AtlasId;
  atlasName: string;
  arms: readonly Turn[];
  /** Turned further once the arms are posed. */
  hands: readonly Turn[];
  sha256: string;
}>;

/** The table in packages/anatomy/stance-arms.md. */
export const STILL_BODIES: readonly StillBody[] = [
  {
    id: "anny-adult-f",
    atlas: "hra-f",
    atlasName: "HRA female",
    arms: [
      { bone: "upperarm01", deg: [8, 1.5, 0.75] },
      { bone: "lowerarm01", deg: [5, -24, 14.5] },
      { bone: "lowerarm02", deg: [0, -28.5, 0] },
      { bone: "wrist", deg: [5.5, 0, 18.75] },
    ],
    hands: [],
    sha256: "dbfd94e84910dfe987323f36edd0fedfe204daa37a7716830dd0d57105c829ce",
  },
  {
    id: "anny-adult-m",
    atlas: "bodyparts3d",
    atlasName: "BodyParts3D",
    arms: [
      { bone: "upperarm01", deg: [-0.5, -11.5, -0.5] },
      { bone: "lowerarm01", deg: [3, 30, -4] },
      { bone: "lowerarm02", deg: [0, 40, 0] },
      { bone: "wrist", deg: [-9, 0, -11.75] },
    ],
    hands: [
      { bone: "lowerarm02", deg: [0, 8, 0] },
      { bone: "wrist", deg: [3.5, 13, -13] },
    ],
    sha256: "5bfa0fc2911b5ec25f26d8ca4e1d0eb0102e3fdb52095acec529f59ed3a0fb79",
  },
];

const DEG = Math.PI / 180;

export const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

const parse = async (bytes: Uint8Array): Promise<Object3D> => {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  await MeshoptDecoder.ready;
  const gltf = await loader.parseAsync(new Uint8Array(bytes).buffer, "");
  gltf.scene.updateMatrixWorld(true);
  return gltf.scene;
};

const onlyMesh = (root: Object3D): Mesh => {
  const meshes: Mesh[] = [];
  root.traverse((node) => {
    if ((node as Mesh).isMesh) meshes.push(node as Mesh);
  });
  if (meshes.length !== 1) throw new Error("Expected one mesh in a demo body.");
  return meshes[0];
};

/** Where every vertex is drawn, skinned when the mesh has a skeleton. */
const drawnPoints = (mesh: Mesh): Float64Array => {
  const count = mesh.geometry.getAttribute("position").count;
  const points = new Float64Array(count * 3);
  const vertex = new Vector3();
  for (let i = 0; i < count; i++) {
    mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld);
    vertex.toArray(points, i * 3);
  }
  return points;
};

const trianglesOf = (mesh: Mesh): ArrayLike<number> => {
  const index = mesh.geometry.getIndex();
  if (!index) throw new Error("A demo body has no triangle list.");
  return index.array;
};

/** Turns each named bone on both sides about the body's axes; bones below follow. */
const turnArms = (root: Object3D, turns: readonly Turn[]): void => {
  const bones = new Map<string, Bone>();
  root.traverse((node) => {
    if ((node as Bone).isBone) bones.set(normaliseJointName(node.name), node as Bone);
  });
  root.updateMatrixWorld(true);
  // Every bone's frame is read before any bone turns.
  const joints = turns.flatMap(({ bone: name, deg }) =>
    (["l", "r"] as const).map((side) => {
      const bone = bones.get(name + side);
      if (!bone) throw new Error(`The rig has no ${name} on side ${side}.`);
      const mirror = side === "l" ? 1 : -1;
      const turn = new Quaternion().setFromEuler(
        new Euler(deg[0] * DEG, mirror * deg[1] * DEG, mirror * deg[2] * DEG, "YZX"),
      );
      return { bone, turn, world: bone.getWorldQuaternion(new Quaternion()) };
    }),
  );
  for (const { bone, turn, world } of joints)
    bone.quaternion.multiply(world.clone().invert()).multiply(turn).multiply(world);
  root.updateMatrixWorld(true);
};

/** The parts of the still files' glTF JSON that the export reads or rewrites. */
type StillGltf = {
  asset: { generator: string; copyright: string };
  accessors: { min?: number[]; max?: number[] }[];
  bufferViews: {
    extensions: {
      EXT_meshopt_compression: { byteOffset?: number; byteLength: number };
    };
  }[];
  buffers: { byteLength: number }[];
  meshes: { primitives: { attributes: { POSITION: number } }[] }[];
  nodes: { translation: number[]; scale: number[] }[];
};

const padded = (bytes: Uint8Array, fill: number): Buffer =>
  Buffer.concat([bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4, fill)]);

const chunk = (type: string, bytes: Buffer): Buffer => {
  const head = Buffer.alloc(8);
  head.writeUInt32LE(bytes.length, 0);
  head.write(type, 4, "latin1");
  return Buffer.concat([head, bytes]);
};

/** The still file with new positions; triangles and shading keep their bytes. */
const withPositions = async (
  still: Uint8Array,
  points: Float64Array,
  copyright: string,
): Promise<Buffer> => {
  await MeshoptEncoder.ready;
  const old = Buffer.from(still);
  const jsonEnd = 20 + old.readUInt32LE(12);
  const gltf = JSON.parse(old.subarray(20, jsonEnd).toString()) as StillGltf;
  const data = old.subarray(jsonEnd + 8);

  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  points.forEach((value, i) => {
    low[i % 3] = Math.min(low[i % 3], value);
    high[i % 3] = Math.max(high[i % 3], value);
  });
  const centre = low.map((value, axis) => (value + high[axis]) / 2);
  const half = Math.max(...low.map((value, axis) => (high[axis] - value) / 2));

  // Normalised 16-bit positions, four values apart, one scale for all axes.
  const count = points.length / 3;
  const stored = new Int16Array(count * 4);
  const min = [32767, 32767, 32767];
  const max = [-32767, -32767, -32767];
  points.forEach((value, i) => {
    const axis = i % 3;
    const whole = Math.round(((value - centre[axis]) / half) * 32767);
    stored[Math.floor(i / 3) * 4 + axis] = whole;
    min[axis] = Math.min(min[axis], whole);
    max[axis] = Math.max(max[axis], whole);
  });

  const views = gltf.bufferViews.map((view) => view.extensions.EXT_meshopt_compression);
  if (views.length !== 3) throw new Error("Expected triangles, positions and shading.");
  const parts = views.map(({ byteOffset = 0, byteLength }) =>
    data.subarray(byteOffset, byteOffset + byteLength),
  );
  parts[1] = Buffer.from(
    MeshoptEncoder.encodeGltfBuffer(
      new Uint8Array(stored.buffer),
      count,
      8,
      "ATTRIBUTES",
    ),
  );
  let offset = 0;
  views.forEach((view, i) => {
    Object.assign(view, { byteOffset: offset, byteLength: parts[i].length });
    offset += padded(parts[i], 0).length;
  });
  gltf.buffers[0].byteLength = offset;
  const position = gltf.meshes[0].primitives[0].attributes.POSITION;
  Object.assign(gltf.accessors[position], { min, max });
  Object.assign(gltf.nodes[0], { translation: centre, scale: [half, half, half] });
  gltf.asset.generator = "twin-llm demo stance export";
  gltf.asset.copyright = copyright;

  const chunks = Buffer.concat([
    chunk("JSON", padded(Buffer.from(JSON.stringify(gltf)), 0x20)),
    chunk("BIN\0", Buffer.concat(parts.map((part) => padded(part, 0)))),
  ]);
  const head = Buffer.alloc(12);
  head.write("glTF", 0, "latin1");
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(head.length + chunks.length, 8);
  return Buffer.concat([head, chunks]);
};

const creditFor = (body: StillBody, hipDeg: number): string =>
  `ANNY — NAVER LABS Europe / NAVER Corporation. Apache-2.0 code over CC0-1.0 MakeHuman-derived shape assets. arXiv:2511.03589. Shading baked by open-twin-xr, body baked with ANNY's own skeleton and posed by TwinLLM; no scan of any person. Hips turned ${hipDeg} degrees and arms turned at shoulder, elbow and wrist to stand like ${body.atlasName}.`;

/** One posed still body, from the pinned rigged and still files. */
export const exportStillBody = async (
  body: StillBody,
  rigged: Uint8Array,
  still: Uint8Array,
): Promise<Buffer> => {
  if (
    sha256(rigged) !== DEMO_STANCE_MEASURED_ON.riggedBodies[body.id] ||
    sha256(still) !== DEMO_BODIES[body.id].sha256
  )
    throw new Error(`${body.id} is not the pinned file; run bun run anatomy:fetch.`);
  const root = await parse(rigged);
  const mesh = onlyMesh(root) as SkinnedMesh;
  const stillMesh = onlyMesh(await parse(still));
  const target = matchVertices(
    { points: drawnPoints(mesh), triangles: trianglesOf(mesh) },
    { points: drawnPoints(stillMesh), triangles: trianglesOf(stillMesh) },
  );

  const binding = bindRig(root);
  if (!binding) throw new Error(`${body.id} has no known rig.`);
  const stance = DEMO_STANCE[body.id][body.atlas];
  applyPose(binding, stancePose(stance));
  turnArms(root, body.arms);
  turnArms(root, body.hands);
  mesh.skeleton.update();

  const posed = drawnPoints(mesh);
  const floor = posed.reduce(
    (least, value, i) => (i % 3 === 1 ? Math.min(least, value) : least),
    Infinity,
  );
  const points = new Float64Array(posed.length);
  target.forEach((to, from) => {
    points[to * 3] = posed[from * 3];
    points[to * 3 + 1] = posed[from * 3 + 1] - floor;
    points[to * 3 + 2] = posed[from * 3 + 2];
  });
  return withPositions(still, points, creditFor(body, stance.hipAdductionDeg));
};

const main = async () => {
  const dir = resolveAnatomyDir(process.env.ANATOMY_DATA_DIR, process.cwd());
  const outDir = process.argv[2] ? resolve(process.argv[2]) : join(dir, "still");
  await mkdir(outDir, { recursive: true });
  for (const body of STILL_BODIES) {
    const [rigged, still] = await Promise.all([
      readFile(riggedBodyFilePath(dir, body.id)),
      readFile(demoBodyFilePath(dir, body.id)),
    ]);
    const glb = await exportStillBody(body, rigged, still);
    const path = join(outDir, `${body.id}.stance-${body.atlas}.glb`);
    await writeFile(`${path}.partial`, glb);
    await rename(`${path}.partial`, path);
    const same = sha256(glb) === body.sha256;
    console.log(`${path}\nsha256 ${sha256(glb)}\nbytes ${glb.byteLength}`);
    console.log(same ? "matches the pin" : `NOT the pinned file (${body.sha256})`);
    if (!same) process.exitCode = 1;
  }
};

if ((import.meta as { main?: boolean }).main) await main();
