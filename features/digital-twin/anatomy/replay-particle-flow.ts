import {
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  SphereGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type GLTF } from "three/addons/loaders/GLTFLoader.js";

import {
  type ParticleKind,
  type ParticleStyle,
} from "../day/charts/your-day-particle-sources";
import { type VesselWarp } from "./standalone-vasculature";
import { SCAN_RENDER_ORDER } from "./depth-prepass";
import { createGlucoseFlow } from "./glucose-flow";

const PHASE_SECONDS: Record<ParticleKind, number> = { glucose: 0, ldl: 0.9, crp: 1.8 };

function markerGeometry(shape: ParticleStyle["shape"], authored: Mesh["geometry"]) {
  if (shape === "authored") return authored.clone().scale(4.5, 4.5, 4.5);
  authored.computeBoundingSphere();
  const radius = (authored.boundingSphere?.radius ?? 0) * 4.5;
  if (shape === "diamond") return new OctahedronGeometry(radius).scale(0.82, 1.25, 0.82);

  const nodes = Array.from({ length: 5 }, (_, i) => {
    const angle = Math.PI / 2 + i * ((2 * Math.PI) / 5);
    return new SphereGeometry(radius * 0.36, 8, 6).translate(
      radius * 0.72 * Math.cos(angle),
      radius * 0.72 * Math.sin(angle),
      0,
    );
  });
  const cluster = mergeGeometries(nodes);
  for (const node of nodes) node.dispose();
  return cluster;
}

export function createReplayParticleFlow(
  asset: Pick<GLTF, "scene" | "animations">,
  kind: ParticleKind,
  shape: ParticleStyle["shape"],
  warp: VesselWarp | null = null,
) {
  const flow = createGlucoseFlow(asset.scene.clone(), asset.animations);
  const authored = flow.particleNodes.find((node) => node instanceof Mesh);
  if (!(authored instanceof Mesh)) {
    flow.dispose();
    throw new Error("The authored particle mesh is missing.");
  }
  const geometry = markerGeometry(shape, authored.geometry);
  const material = new MeshBasicMaterial({
    depthTest: false,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
  });
  const mesh = new InstancedMesh(geometry, material, flow.maxParticles);
  mesh.name = `ReplayParticles:${kind}:${shape}`;
  mesh.renderOrder = SCAN_RENDER_ORDER + 1;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  flow.update(PHASE_SECONDS[kind]);

  const marker = new Matrix4();
  const at = new Vector3();
  const updateMarkers = () => {
    // The animation tree stays detached. Its world matrices are already in Atlas space.
    flow.root.updateMatrixWorld(true);
    for (let i = 0; i < mesh.count; i++) {
      const node = flow.particleNodes[i]!;
      if (!warp) {
        mesh.setMatrixAt(i, node.matrixWorld);
        continue;
      }
      // Only the position follows the fitted vessels; size and turn stay authored.
      marker.copy(node.matrixWorld);
      warp(at.setFromMatrixPosition(marker));
      mesh.setMatrixAt(i, marker.setPosition(at));
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  return {
    mesh,
    setVesselsVisible(visible: boolean) {
      mesh.visible = visible && mesh.count > 0;
      return mesh.visible;
    },
    setDensity(density: number) {
      mesh.count = Math.round(density * flow.maxParticles);
      updateMarkers();
    },
    update(deltaSeconds: number) {
      flow.update(deltaSeconds);
      updateMarkers();
    },
    dispose() {
      flow.dispose();
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
