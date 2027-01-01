/**
 * Host CLI: two files for apps that show each layer on its own.
 *
 * Usage (from repo root, after `bun run anatomy:fetch`):
 *   bun run anatomy:export-layers [--out-dir <dir>]
 *
 * - `bodyparts3d-heart-vessels.glb`: BodyParts3D's cardiovascular mesh cut into
 *   the heart, its coronary vessels and all other vessels, by each part's own
 *   anatomy ID and name. No vertex is moved: same frame, scale and values.
 * - `skeleton.hra-f.glb`: a head-to-feet skeleton in HRA female's frame (`hra.ao.glb`'s
 *   scene root), from three donors, since no source here has a whole female one:
 *   her own spine and discs (HRA female, whose pelvis lacks the pubis and
 *   ischium); pelvis, ribs 2 to 12, costal cartilages and sternum from a second
 *   woman (open-anatomy s0859); the skull, hyoid, shoulders, arms, hands, legs,
 *   feet and first ribs from BodyParts3D, a male donor, fitted as the website
 *   fits his vessels. Then the limbs are moved, whole and unturned, to meet the
 *   trunk (PELVIS_IN_HRA_FEMALE, LEG_SHIFT, SHOULDER_SHIFT). HRA's and s0859's
 *   dense meshes are thinned within MAX_THINNING_M.
 *
 * Runs the website's own code on the pinned files, on the CPU, and writes to
 * `data/anatomy/fitted/` (gitignored) or `--out-dir`. It prints each file's
 * SHA-256 and size. All sources are CC BY 4.0; each node names its source and
 * each file carries the credits (NOTICE).
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { Document, NodeIO, type Primitive } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { compactPrimitive, prune, quantize, reorder } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import {
  BufferAttribute,
  type BufferGeometry,
  Matrix4,
  Mesh,
  type Object3D,
  Vector3,
} from "three";

import { femaleSkeletonSupplement } from "../../features/digital-twin/anatomy/female-skeleton";
import { HEART_STRUCTURES } from "../../features/digital-twin/anatomy/heart-geometry";
import {
  replaceStandaloneVasculature,
  vesselFitOf,
} from "../../features/digital-twin/anatomy/standalone-vasculature";
import {
  bakedGeometry,
  BONE_NAMES,
  fittedStructures,
  HEART_STRUCTURE,
} from "../../features/digital-twin/anatomy/take-apart-pieces";
import { groupKey, normaliseGroup } from "../../packages/anatomy/hra-groups";
import { ATLASES } from "../../packages/anatomy/manifest";
import { FITTED_DIR_NAME, resolveAnatomyDir } from "../../packages/anatomy/paths";
import {
  S0859_ATTRIBUTION,
  S0859_PIN,
  skeletonGroupKey,
} from "../../packages/anatomy/skeletons";

import { parse, sha256 } from "./bake-fitted-vessels";

export const HEART_VESSELS_FILE = "bodyparts3d-heart-vessels.glb";
export const FEMALE_SKELETON_FILE = "skeleton.hra-f.glb";

/** The thinned surface stays this close (m) to the source's, by meshoptimizer's own measure. */
export const MAX_THINNING_M = 0.0003;

const LICENCE = "CC BY 4.0";
const BODYPARTS3D_CREDIT =
  "BodyParts3D, © The Database Center for Life Science, CC BY 4.0";
const HRA_CREDIT = "HuBMAP Human Reference Atlas (HRA), humanatlas.io, CC BY 4.0";

const nodeIo = async (): Promise<NodeIO> => {
  await Promise.all([
    MeshoptDecoder.ready,
    MeshoptEncoder.ready,
    MeshoptSimplifier.ready,
  ]);
  return new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({
      "meshopt.decoder": MeshoptDecoder,
      "meshopt.encoder": MeshoptEncoder,
    });
};

const compress = (document: Document) => {
  document.createExtension(KHRMeshQuantization).setRequired(true);
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
};

export type HeartPart = "heart" | "coronary vessels" | "blood vessels";

/** Which file node a cardiovascular part belongs to: the website's own two lists. */
export const heartPartOf = (ontologyId: string, name: string): HeartPart => {
  if (HEART_STRUCTURES.has(ontologyId)) return "heart";
  return HEART_STRUCTURE.test(name) ? "coronary vessels" : "blood vessels";
};

type Structure = Readonly<{ system: string; ontologyid: string; name: string }>;
const isStructure = (value: unknown): value is Structure => {
  const row = value as Partial<Structure> | null;
  return (
    typeof row?.system === "string" &&
    typeof row.ontologyid === "string" &&
    typeof row.name === "string"
  );
};

/** BodyParts3D's cardiovascular mesh as three nodes that share its frame. */
export const splitHeart = async (bodyParts3d: Uint8Array): Promise<Uint8Array> => {
  const io = await nodeIo();
  const document = await io.readBinary(bodyParts3d);
  const root = document.getRoot();
  const source = root
    .listNodes()
    .find((node) => node.getExtras().system === "cardiovascular");
  const whole = source?.getMesh()?.listPrimitives()[0];
  const ids = whole?.getAttribute("_STRUCTURE");
  const index = whole?.getIndices()?.getArray();
  const structures = [source, ...root.listScenes(), root]
    .map((holder) => holder?.getExtras().structures)
    .find(Array.isArray);
  if (!source || !whole || !ids || !index || !structures?.every(isStructure))
    throw new Error("BodyParts3D has no cardiovascular mesh with named parts.");

  const triangles = new Map<HeartPart, number[]>([
    ["heart", []],
    ["coronary vessels", []],
    ["blood vessels", []],
  ]);
  const counted = new Map<HeartPart, Set<number>>();
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t] ?? 0, index[t + 1] ?? 0, index[t + 2] ?? 0];
    const [id = -1, ...others] = corners.map((corner) => ids.getScalar(corner));
    const structure = structures[id];
    if (!structure || others.some((other) => other !== id))
      throw new Error("A triangle of BodyParts3D's vessels has no part of its own.");
    const part = heartPartOf(structure.ontologyid, structure.name);
    triangles.get(part)?.push(...corners);
    counted.set(part, (counted.get(part) ?? new Set()).add(id));
  }

  const scene = document.createScene("heart and vessels");
  for (const [part, corners] of triangles) {
    const primitive = whole.clone();
    primitive.setAttribute("_STRUCTURE", null);
    primitive.setIndices(
      document
        .createAccessor()
        .setType("SCALAR")
        .setArray(Uint32Array.from(corners))
        .setBuffer(root.listBuffers()[0] ?? null),
    );
    compactPrimitive(primitive);
    scene.addChild(
      document
        .createNode(part)
        .setMatrix(source.getWorldMatrix())
        .setMesh(document.createMesh(part).addPrimitive(primitive))
        .setExtras({
          name: part,
          layer: part === "blood vessels" ? "vessels" : "organs",
          parts: counted.get(part)?.size ?? 0,
          source: "BodyParts3D",
          licence: LICENCE,
        }),
    );
  }
  for (const old of root.listScenes()) if (old !== scene) old.dispose();
  for (const node of root.listNodes())
    if (!scene.listChildren().includes(node)) node.dispose();
  root.setDefaultScene(scene);
  root.getAsset().copyright = `${BODYPARTS3D_CREDIT}; heart and vessels separated by TwinLLM`;
  await document.transform(
    prune({ keepAttributes: true }),
    reorder({ encoder: MeshoptEncoder, target: "size" }),
  );
  compress(document);
  return io.writeBinary(document);
};

export type BoneSource = "HRA female" | "open-anatomy s0859" | "BodyParts3D";
export type Bone = Readonly<{
  name: string;
  source: BoneSource;
  geometry: BufferGeometry;
}>;

/** BodyParts3D's bones that her own spine, pelvis or ribcage stands for. */
const HER_OWN =
  /vertebra|^atlas$|^axis$|^sacrum$|^(left|right) hip$|stern|manubrium|xiphoid|costal/;
const LOWER_RIB = /(?<!first) rib$/;

/** Whether the male donor's bone is used: what neither female source has. */
export const fromMaleDonor = (name: string): boolean =>
  name !== "" && !HER_OWN.test(name) && !LOWER_RIB.test(name);

/**
 * Where s0859's sacrum and hip bones sit in HRA female's frame (metres): the
 * build's own frame turned and moved, at its true size, onto HRA female's
 * partial pelvis (nearest points, median 3.5 mm). Holds for the pinned build only.
 */
// prettier-ignore
export const PELVIS_IN_HRA_FEMALE = new Matrix4().set(
  0.992235, 0.001319, 0.124367, -0.011085,
  -0.011292, 0.996769, 0.079520, 0.269100,
  -0.123860, -0.080307, 0.989045, -0.086987,
  0, 0, 0, 1,
);

type Shift = readonly [number, number, number];
/** Moves each leg so its femoral head sits in that pelvis's socket (metres). */
export const LEG_SHIFT: Readonly<Record<"left" | "right", Shift>> = {
  left: [0.0004, -0.0128, 0.027],
  right: [0.0002, -0.0127, 0.0276],
};

/** Moves both shoulders and arms so the collarbones meet s0859's sternum (metres). */
export const SHOULDER_SHIFT: Shift = [-0.01, -0.024, -0.005];

const LEG =
  /femur|thigh|knee|tibia|fibula|calcaneus|talus|navicular bone|cuneiform|cuboid|metatarsal|foot|toe/;
const ARM =
  /clavicle|scapula|humerus|radius|ulna|scaphoid|lunate|triquetral|pisiform|trapezi|trapezoid|capitate|hamate|metacarpal|hand|finger|thumb/;
/** Her spine's midline (m): a leg bone left of it follows the left leg. */
const MIDLINE_X = -0.01;

/** How far a male donor's bone moves to meet the trunk; nothing for the head and first ribs. */
export const limbShift = (name: string, x: number): Shift => {
  if (LEG.test(name)) return x > MIDLINE_X ? LEG_SHIFT.left : LEG_SHIFT.right;
  return ARM.test(name) ? SHOULDER_SHIFT : [0, 0, 0];
};

/** HRA female's groups kept: s0859 brings the sternum and pelvis, the legs their own knees. */
const HER_GROUPS: Readonly<Record<string, string>> = {
  vertebrae: "spine",
  intervertebraldisk: "intervertebral discs",
};

const meshesOf = (root: Object3D): readonly Mesh[] => {
  const out: Mesh[] = [];
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    if (node instanceof Mesh) out.push(node);
  });
  return out;
};

/** Every bone of the whole female skeleton, in HRA female's frame, unthinned. */
export const femaleBones = async (
  hraF: Uint8Array,
  bodyParts3d: Uint8Array,
  s0859: Uint8Array,
): Promise<readonly Bone[]> => {
  const [atlas, body, ribcage] = await Promise.all([
    parse(hraF),
    parse(bodyParts3d),
    parse(s0859),
  ]);
  const bones: Bone[] = [];
  for (const mesh of meshesOf(atlas)) {
    const key = groupKey(mesh.userData, mesh.name);
    const name = key && HER_GROUPS[normaliseGroup(key)];
    if (name)
      bones.push({
        name,
        source: "HRA female",
        geometry: bakedGeometry(mesh, mesh.matrixWorld),
      });
  }
  // Before the ribcage is placed: the pelvis has a place of its own.
  for (const mesh of meshesOf(ribcage))
    if (skeletonGroupKey(mesh.userData) === "Pelvis")
      bones.push({
        name: String(mesh.userData.name),
        source: "open-anatomy s0859",
        geometry: bakedGeometry(
          mesh,
          PELVIS_IN_HRA_FEMALE.clone().multiply(mesh.matrixWorld),
        ),
      });
  const { groupOf } = femaleSkeletonSupplement(ribcage, false);
  for (const mesh of meshesOf(ribcage))
    if (groupOf(mesh.userData) !== null)
      bones.push({
        name: String(mesh.userData.name),
        source: "open-anatomy s0859",
        geometry: bakedGeometry(mesh, mesh.matrixWorld),
      });

  const boneMesh = meshesOf(body).find((mesh) => mesh.name === "musculoskeletalbone");
  replaceStandaloneVasculature(atlas, body, true);
  const fit = vesselFitOf(atlas);
  if (!boneMesh || !fit)
    throw new Error("BodyParts3D's bones could not be fitted to HRA female.");
  // BodyParts3D holds its hyoid bone twice, point for point.
  const seen = new Set<string>();
  for (const { name, geometry } of fittedStructures(boneMesh, fromMaleDonor, fit)) {
    const bytes = new Uint8Array(geometry.getAttribute("position").array.buffer);
    const same = `${name} ${sha256(bytes)}`;
    if (seen.has(same)) continue;
    seen.add(same);
    geometry.computeBoundingBox();
    const centre = geometry.boundingBox?.getCenter(new Vector3()) ?? new Vector3();
    geometry.translate(...limbShift(name, centre.x));
    bones.push({ name: BONE_NAMES[name] ?? name, source: "BodyParts3D", geometry });
  }
  return bones;
};

/** Thins a dense mesh within MAX_THINNING_M; returns the distance it reports (m). */
const thin = (geometry: BufferGeometry): number => {
  const index = geometry.index;
  if (!index) return 0;
  const positions = new Float32Array(geometry.getAttribute("position").array);
  const [indices, error] = MeshoptSimplifier.simplify(
    Uint32Array.from(index.array),
    positions,
    3,
    0,
    MAX_THINNING_M,
    ["ErrorAbsolute"],
  );
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  return error;
};

export type SkeletonFile = Readonly<{ glb: Uint8Array; thinnedM: number }>;

/** The bones as one compressed GLB, one node each. */
export const writeSkeleton = async (bones: readonly Bone[]): Promise<SkeletonFile> => {
  const io = await nodeIo();
  const document = new Document();
  const buffer = document.createBuffer();
  const scene = document.createScene("female skeleton");
  document.getRoot().setDefaultScene(scene);
  const material = document
    .createMaterial("bone")
    .setBaseColorFactor([0.79, 0.72, 0.6, 1])
    .setMetallicFactor(0)
    .setRoughnessFactor(0.8);
  const vectors = (array: Float32Array<ArrayBuffer>) =>
    document.createAccessor().setType("VEC3").setArray(array).setBuffer(buffer);
  let thinnedM = 0;
  for (const { name, source, geometry: original } of bones) {
    const geometry = original.clone();
    if (source !== "BodyParts3D") thinnedM = Math.max(thinnedM, thin(geometry));
    const primitive: Primitive = document
      .createPrimitive()
      .setMaterial(material)
      .setAttribute(
        "POSITION",
        vectors(new Float32Array(geometry.getAttribute("position").array)),
      )
      .setAttribute(
        "NORMAL",
        vectors(new Float32Array(geometry.getAttribute("normal").array)),
      )
      .setIndices(
        document
          .createAccessor()
          .setType("SCALAR")
          .setArray(Uint32Array.from(geometry.index?.array ?? []))
          .setBuffer(buffer),
      );
    compactPrimitive(primitive);
    scene.addChild(
      document
        .createNode(name)
        .setMesh(document.createMesh(name).addPrimitive(primitive))
        .setExtras({
          name,
          layer: "bones",
          source,
          donor: source === "BodyParts3D" ? "male" : "female",
          licence: LICENCE,
        }),
    );
  }
  document.getRoot().getAsset().copyright = [
    `Spine and discs: ${HRA_CREDIT}`,
    `pelvis, ribs 2 to 12, costal cartilages and sternum: ${S0859_ATTRIBUTION}; meshed by open-anatomy`,
    `all other bones, from a male donor: ${BODYPARTS3D_CREDIT}`,
    "fitted to each other and thinned by TwinLLM",
  ].join("; ");
  await document.transform(
    quantize({
      pattern: /^(POSITION|NORMAL)$/,
      quantizePosition: 16,
      quantizeNormal: 8,
    }),
    reorder({ encoder: MeshoptEncoder, target: "size" }),
  );
  compress(document);
  return { glb: await io.writeBinary(document), thinnedM };
};

const valueOf = (argv: readonly string[], flag: string): string | null => {
  const at = argv.indexOf(flag);
  return at >= 0 ? (argv[at + 1] ?? null) : null;
};

const main = async () => {
  const dir = resolveAnatomyDir(process.env.ANATOMY_DATA_DIR, process.cwd());
  const outDir = valueOf(process.argv, "--out-dir") ?? join(dir, FITTED_DIR_NAME);
  const read = async (name: string) => new Uint8Array(await readFile(join(dir, name)));
  const [hraF, bodyParts3d, s0859] = await Promise.all([
    read(ATLASES["hra-f"].fileName),
    read(ATLASES.bodyparts3d.fileName),
    read(S0859_PIN.fileName),
  ]);
  for (const [name, bytes, pin] of [
    [ATLASES["hra-f"].fileName, hraF, ATLASES["hra-f"].sha256],
    [ATLASES.bodyparts3d.fileName, bodyParts3d, ATLASES.bodyparts3d.sha256],
    [S0859_PIN.fileName, s0859, S0859_PIN.sha256],
  ] as const)
    if (sha256(bytes) !== pin) throw new Error(`${name} does not match its pin.`);

  const skeleton = await writeSkeleton(await femaleBones(hraF, bodyParts3d, s0859));
  await mkdir(outDir, { recursive: true });
  for (const [name, glb] of [
    [HEART_VESSELS_FILE, await splitHeart(bodyParts3d)],
    [FEMALE_SKELETON_FILE, skeleton.glb],
  ] as const) {
    const path = join(outDir, name);
    await writeFile(`${path}.partial`, glb);
    await rename(`${path}.partial`, path);
    console.log(`${path}\nsha256 ${sha256(glb)}\nbytes ${glb.byteLength}`);
  }
  console.log(`thinned within ${(skeleton.thinnedM * 1000).toFixed(2)} mm`);
};

if ((import.meta as { main?: boolean }).main) await main();
