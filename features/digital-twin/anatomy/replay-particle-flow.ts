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
import { GLUCOSE_EFFECT } from "@/packages/anatomy/effects";
import {
  PARTICLE_ORIGINS,
  type ParticleOrigin,
} from "@/packages/anatomy/particle-origins";

import { SCAN_RENDER_ORDER } from "./depth-prepass";
import { createGlucoseFlow } from "./glucose-flow";
import {
  authoredSpacing,
  extractVesselRoutes,
  outwardParticle,
  outwardSegments,
  outwardSlots,
} from "./vessel-routes";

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
  origin?: ParticleOrigin,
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
  mesh.renderOrder = SCAN_RENDER_ORDER + 1;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.name = origin
    ? `ReplayParticles:${kind}:${shape}:${origin}`
    : `ReplayParticles:${kind}:${shape}`;
  const clip = asset.animations.find(({ name }) => name === GLUCOSE_EFFECT.clip);
  const routes = origin && clip ? extractVesselRoutes(flow.particleNodes, clip) : [];
  const slots =
    origin && routes.length > 0
      ? outwardSlots(
          outwardSegments(routes, new Vector3(...PARTICLE_ORIGINS[origin])),
          authoredSpacing(routes, flow.maxParticles),
          flow.maxParticles,
        )
      : [];
  // Without an origin, or any route to leave it by, the authored flow plays.
  const outward = slots.length > 0;
  // Full density fills every slot, so the particles keep the authored spacing.
  const capacity = outward ? slots.length : flow.maxParticles;
  let time = PHASE_SECONDS[kind];
  if (!outward) flow.update(time);

  const position = new Vector3();
  const scale = new Vector3();
  const matrix = new Matrix4();
  const updateMarkers = () => {
    // The animation tree stays detached. Its world matrices are already in Atlas space.
    flow.root.updateMatrixWorld(true);
    for (let i = 0; i < mesh.count; i++) {
      const node = flow.particleNodes[i]!;
      if (outward) {
        const size = outwardParticle(slots[i]!, time, position);
        matrix
          .compose(position, node.quaternion, scale.setScalar(size))
          .premultiply(flow.root.matrixWorld);
        mesh.setMatrixAt(i, matrix);
      } else mesh.setMatrixAt(i, node.matrixWorld);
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
      mesh.count = Math.round(density * capacity);
      updateMarkers();
    },
    update(deltaSeconds: number) {
      time += deltaSeconds;
      if (!outward) flow.update(deltaSeconds);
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
