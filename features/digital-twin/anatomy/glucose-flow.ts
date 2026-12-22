import {
  AnimationMixer,
  LoopRepeat,
  Matrix4,
  Mesh,
  Vector3,
  type AnimationClip,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";

import { GLUCOSE_EFFECT } from "@/packages/anatomy/effects";
import { type AtlasId } from "@/packages/anatomy/manifest";

import { SCAN_RENDER_ORDER } from "./depth-prepass";
import { type VesselWarp } from "./standalone-vasculature";

/** `missing`: the file is not fetched here, which is a setup step, not a failure. */
export type GlucoseStatus = "idle" | "loading" | "ready" | "missing" | "error";

/**
 * Why the particles cannot show, or null. They are authored on BodyParts3D's
 * vessels, so another atlas has them only while it draws those vessels
 * (`vessels`, fitted to it by `replaceStandaloneVasculature`).
 */
export const glucoseUnavailable = (
  atlasId: AtlasId,
  fitted: boolean,
  moving: boolean,
  vessels = false,
): string | null => {
  if (atlasId !== "bodyparts3d" && !vessels)
    return "Particles are available only with BodyParts3D.";
  if (fitted) return "Particles are not available with a fitted atlas.";
  if (moving) return "Particles are available only in the standing pose.";
  return null;
};

const toRoot = new Matrix4();
const toParent = new Matrix4();
const at = new Vector3();
/** Warps each particle's position, keeping where it was in `authored`. */
const warpParticles = (
  root: Object3D,
  particles: readonly { node: Object3D }[],
  warp: VesselWarp,
  authored: Map<Object3D, Vector3>,
): void => {
  root.updateMatrixWorld(true);
  toRoot.copy(root.matrixWorld).invert();
  for (const { node } of particles) {
    const parent = node.parent;
    if (!parent) continue;
    authored.set(node, node.position.clone());
    warp(at.setFromMatrixPosition(node.matrixWorld).applyMatrix4(toRoot));
    toParent.copy(parent.matrixWorld).invert();
    node.position.copy(at.applyMatrix4(root.matrixWorld).applyMatrix4(toParent));
  }
};

/** Typed implementation of the handoff's metadata/name and visibility contract. */
export const createGlucoseFlow = (
  root: Object3D,
  clips: readonly AnimationClip[],
  presentation: "authored" | "replay-markers" = "authored",
) => {
  const particles: { node: Object3D; rank: number }[] = [];
  root.traverse((node) => {
    const match = /^GlucoseParticle_(\d{3})$/.exec(node.name);
    const metadata: unknown = node.userData.glucoseDensityRank;
    if (!match && metadata === undefined) return;
    const rank = metadata === undefined ? Number(match?.[1]) : metadata;
    if (
      typeof rank !== "number" ||
      !Number.isInteger(rank) ||
      (match && rank !== Number(match[1])) ||
      (node.userData.glucoseDensityCount !== undefined &&
        node.userData.glucoseDensityCount !== GLUCOSE_EFFECT.maxParticles) ||
      (node.userData.glucoseDensityVersion !== undefined &&
        node.userData.glucoseDensityVersion !== 1)
    ) {
      throw new Error(`Invalid glucose density metadata: ${node.name}`);
    }
    particles.push({ node, rank });
  });
  particles.sort((a, b) => a.rank - b.rank);
  if (
    particles.length !== GLUCOSE_EFFECT.maxParticles ||
    particles.some(({ rank }, index) => rank !== index)
  ) {
    throw new Error("Glucose particle pool is incomplete or has duplicate ranks.");
  }
  const clip = clips.find((candidate) => candidate.name === GLUCOSE_EFFECT.clip);
  if (!clip) throw new Error("GlucoseFlow animation is missing.");
  if (presentation === "replay-markers") {
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    for (const { node } of particles) {
      if (!(node instanceof Mesh)) continue;
      geometries.add(node.geometry);
      for (const material of Array.isArray(node.material)
        ? node.material
        : [node.material]) {
        materials.add(material);
      }
      Object.assign(node, { renderOrder: SCAN_RENDER_ORDER + 1 });
    }
    // Keep authored paths and keyframes; draw legible markers over the atlas depth passes.
    for (const geometry of geometries) geometry.scale(4.5, 4.5, 4.5);
    for (const material of materials) {
      Object.assign(material, { depthTest: false, depthWrite: false, transparent: true });
    }
  }
  /** Each warped particle's authored position, put back before the next step. */
  const authored = new Map<Object3D, Vector3>();
  const mixer = new AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.setLoop(LoopRepeat, Infinity);
  action.setEffectiveTimeScale(1);
  action.play();
  mixer.update(0);

  return {
    root,
    maxParticles: particles.length,
    particleNodes: particles.map(({ node }) => node),
    setDensity(density: number): number {
      if (!Number.isFinite(density) || density < 0 || density > 1) {
        throw new RangeError("Particle density must be a finite number between 0 and 1.");
      }
      const count = Math.round(density * particles.length);
      for (const { node, rank } of particles)
        Object.assign(node, { visible: rank < count });
      return count;
    },
    /**
     * Steps the animation; with a warp, each particle's position then follows
     * the fitted vessels (`vesselWarpOf`), in the flow root's frame. Each step
     * starts again from the authored positions, so the warp never stacks.
     */
    update(deltaSeconds: number, warp: VesselWarp | null = null): void {
      for (const [node, position] of authored) node.position.copy(position);
      authored.clear();
      mixer.update(deltaSeconds);
      if (warp) warpParticles(root, particles, warp, authored);
    },
    dispose(): void {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
};
