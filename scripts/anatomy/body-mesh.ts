import { type Mesh, type Object3D, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** A GLB's scene, with every world matrix up to date. */
export const parseGlb = async (bytes: Uint8Array): Promise<Object3D> => {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  await MeshoptDecoder.ready;
  const gltf = await loader.parseAsync(new Uint8Array(bytes).buffer, "");
  gltf.scene.updateMatrixWorld(true);
  return gltf.scene;
};

/** The one mesh a demo body file holds. */
export const onlyMesh = (root: Object3D): Mesh => {
  const meshes: Mesh[] = [];
  root.traverse((node) => {
    if ((node as Mesh).isMesh) meshes.push(node as Mesh);
  });
  if (meshes.length !== 1) throw new Error("Expected one mesh in a demo body.");
  return meshes[0];
};

/** Where every vertex is drawn, skinned when the mesh has a skeleton. */
export const drawnPoints = (mesh: Mesh): Float64Array => {
  const count = mesh.geometry.getAttribute("position").count;
  const points = new Float64Array(count * 3);
  const vertex = new Vector3();
  for (let i = 0; i < count; i++) {
    mesh.getVertexPosition(i, vertex).applyMatrix4(mesh.matrixWorld);
    vertex.toArray(points, i * 3);
  }
  return points;
};

export const trianglesOf = (mesh: Mesh): ArrayLike<number> => {
  const index = mesh.geometry.getIndex();
  if (!index) throw new Error("A demo body has no triangle list.");
  return index.array;
};
