/**
 * Host CLI: bake BodyParts3D's blood vessels, fitted to HRA female as the
 * website fits them, into one GLB for apps that cannot run the fit.
 *
 * Usage (from repo root, after `bun run anatomy:fetch`):
 *   bun run anatomy:bake-fitted-vessels
 *
 * Runs the website's own code (`replaceStandaloneVasculature` with the fit to
 * the anatomy, `standalone-vasculature.ts` and `vessel-fit.ts`) on the pinned
 * `bodyparts3d.ao.glb` and `hra.ao.glb`, on the CPU, and writes the fitted
 * vessels alone, in HRA female's frame, to
 * `data/anatomy/fitted/bodyparts3d-vessels.hra-f.glb` (gitignored). It prints
 * the file's SHA-256 and size. No nerves: the arms keep the fit's own pose, as
 * on the website without the peripheral nerves. The male donor's genital
 * vessels and the vessels inside the heart are left out, as on the website.
 *
 * The file is a BodyParts3D derivative and carries its credit (NOTICE). Until
 * DBCLS confirms the relicence in writing, the worst case is share-alike under
 * CC BY-SA 2.1 JP on this model file, never on this code.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { type Object3D, Mesh, Scene } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

import { replaceStandaloneVasculature } from "../../features/digital-twin/anatomy/standalone-vasculature";
import { ATLASES } from "../../packages/anatomy/manifest";
import { FITTED_DIR_NAME, resolveAnatomyDir } from "../../packages/anatomy/paths";

export const FITTED_VESSELS_FILE = "bodyparts3d-vessels.hra-f.glb";

const parse = async (bytes: Uint8Array): Promise<Object3D> => {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  await MeshoptDecoder.ready;
  const gltf = await loader.parseAsync(
    bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer,
    "",
  );
  return gltf.scene;
};

/**
 * HRA female's scene with BodyParts3D's vessels fitted in, as the website
 * builds it, and the fitted vessel mesh, in the scene root's frame.
 */
export const fittedVessels = async (
  hraF: Uint8Array,
  bodyParts3d: Uint8Array,
): Promise<Mesh> => {
  const organs = await parse(hraF);
  const body = await parse(bodyParts3d);
  const before = new Set(organs.children);
  replaceStandaloneVasculature(organs, body, true);
  const added = organs.children.filter((node) => !before.has(node));
  const vessels = added.find((node): node is Mesh => node instanceof Mesh);
  if (!vessels || added.length !== 1)
    throw new Error("Expected one fitted vessel mesh in HRA female.");
  // `bakeFit` wrote the vertices in the scene root's frame; the mesh's own
  // transform stays identity, so the file holds them as they are drawn.
  if (!vessels.matrix.equals(vessels.matrix.clone().identity()))
    throw new Error("The fitted vessel mesh has a transform of its own.");
  return vessels;
};

/**
 * GLTFExporter writes a GLB through the browser's FileReader, which Bun lacks:
 * the two reads it uses, over `Blob`, which Bun has.
 */
class BlobReader {
  result: ArrayBuffer | string | null = null;
  onloadend: (() => void) | null = null;
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
  readAsDataURL(blob: Blob) {
    void blob.arrayBuffer().then((buffer) => {
      this.result = `data:${blob.type || "application/octet-stream"};base64,${Buffer.from(buffer).toString("base64")}`;
      this.onloadend?.();
    });
  }
}

/** The fitted vessels alone, as a binary glTF. */
export const exportVessels = async (vessels: Mesh): Promise<Uint8Array> => {
  const global = globalThis as { FileReader?: unknown };
  global.FileReader ??= BlobReader;
  const scene = new Scene();
  const mesh = new Mesh(vessels.geometry, vessels.material);
  mesh.name = vessels.name || "bloodvasculature";
  mesh.userData = {
    credit:
      "BodyParts3D, © The Database Center for Life Science, CC BY 4.0 (relicence from CC BY-SA 2.1 JP awaiting DBCLS's written confirmation); fitted to the HuBMAP Human Reference Atlas female (CC BY 4.0) by TwinLLM",
  };
  scene.add(mesh);
  const out = await new GLTFExporter().parseAsync(scene, { binary: true });
  if (!(out instanceof ArrayBuffer))
    throw new Error("GLTFExporter did not return a GLB.");
  return new Uint8Array(out);
};

export const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

const main = async () => {
  const dir = resolveAnatomyDir(process.env.ANATOMY_DATA_DIR, process.cwd());
  const [hraF, bodyParts3d] = await Promise.all([
    readFile(join(dir, ATLASES["hra-f"].fileName)),
    readFile(join(dir, ATLASES.bodyparts3d.fileName)),
  ]);
  const glb = await exportVessels(
    await fittedVessels(new Uint8Array(hraF), new Uint8Array(bodyParts3d)),
  );
  const outDir = join(dir, FITTED_DIR_NAME);
  await mkdir(outDir, { recursive: true });
  const path = join(outDir, FITTED_VESSELS_FILE);
  await writeFile(`${path}.partial`, glb);
  await rename(`${path}.partial`, path);
  console.log(`${path}\nsha256 ${sha256(glb)}\nbytes ${glb.byteLength}`);
};

if ((import.meta as { main?: boolean }).main) await main();
