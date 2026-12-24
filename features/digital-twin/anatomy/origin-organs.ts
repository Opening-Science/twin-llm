"use client";

import {
  BufferAttribute,
  BufferGeometry,
  Matrix4,
  Mesh,
  type Object3D,
  Vector3,
} from "three";

import { groupKey, normaliseGroup } from "@/packages/anatomy/hra-groups";
import { atlasApiUrl } from "@/packages/anatomy/manifest";
import {
  HRA_TO_PARTICLE_FRAME,
  isParticleOrigin,
  type ParticleOrigin,
} from "@/packages/anatomy/particle-origins";

import { disposeObject3D } from "../dispose-object";
import { loadAtlasGltf } from "./load-atlas";

/** Organ shapes, by origin, in the particles' frame. */
export type OriginOrgans = ReadonlyMap<ParticleOrigin, readonly BufferGeometry[]>;

/** The organ atlas the origins were read from, for a body without organ groups. */
const ORGAN_ATLAS = "hra-m";

/** A mesh's positions in the particle frame, as plain floats, without its other attributes. */
function bakedGeometry(mesh: Mesh, frame: Matrix4) {
  const source = mesh.geometry.getAttribute("position");
  const matrix = frame.clone().multiply(mesh.matrixWorld);
  const positions = new Float32Array(source.count * 3);
  const point = new Vector3();
  for (let i = 0; i < source.count; i++) {
    point
      .fromBufferAttribute(source, i)
      .applyMatrix4(matrix)
      .toArray(positions, i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  const index = mesh.geometry.getIndex();
  if (index) geometry.setIndex(new BufferAttribute(Uint32Array.from(index.array), 1));
  // The frame's uniform scale keeps the winding, so front faces stay in front.
  return geometry;
}

/**
 * The origin organs of the atlas on screen, in the particles' frame: each
 * part's shape taken from `root` and through `rootToParticles` (the
 * particles' placement, inverted, after the root's own matrix). So the glow
 * covers the liver that is drawn (HRA female's on a female body) wherever the
 * particles' vessels were fitted. Null when no part is an origin (BodyParts3D).
 */
export function atlasOriginOrgans(
  root: Object3D,
  parts: readonly Readonly<{ mesh: Mesh; group: string | null }>[],
  rootToParticles: Matrix4,
): OriginOrgans | null {
  root.updateMatrixWorld(true);
  const outOfRoot = root.matrixWorld.clone().invert();
  const byOrgan = new Map<ParticleOrigin, BufferGeometry[]>();
  for (const { mesh, group } of parts) {
    if (!group || !isParticleOrigin(group)) continue;
    const frame = rootToParticles.clone().multiply(outOfRoot);
    byOrgan.set(group, [...(byOrgan.get(group) ?? []), bakedGeometry(mesh, frame)]);
  }
  return byOrgan.size > 0 ? byOrgan : null;
}

/** Copies of `organs` with every point moved by `move` (a vessel warp). */
export function movedOrgans(organs: OriginOrgans, move: (point: Vector3) => void) {
  const point = new Vector3();
  const moved = new Map<ParticleOrigin, BufferGeometry[]>();
  for (const [origin, shapes] of organs) {
    moved.set(
      origin,
      shapes.map((shape) => {
        const copy = shape.clone();
        const positions = copy.getAttribute("position");
        for (let i = 0; i < positions.count; i++) {
          move(point.fromBufferAttribute(positions, i));
          positions.setXYZ(i, point.x, point.y, point.z);
        }
        return copy;
      }),
    );
  }
  return moved as OriginOrgans;
}

let organs: Promise<OriginOrgans> | null = null;

/**
 * The shapes of the organs particles can start from, placed on the body the
 * particles run through. Loaded once, the first time an origin glows; the
 * rest of the atlas is freed straight away.
 */
export function loadOriginOrgans() {
  organs ??= loadAtlasGltf(atlasApiUrl(ORGAN_ATLAS), () => undefined).then(
    ({ scene }) => {
      const { scale, offset } = HRA_TO_PARTICLE_FRAME;
      const frame = new Matrix4().makeScale(scale, scale, scale).setPosition(...offset);
      scene.updateMatrixWorld(true);
      const byOrgan = new Map<ParticleOrigin, BufferGeometry[]>();
      scene.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        const raw = groupKey(node.userData, node.name);
        const group = raw && normaliseGroup(raw);
        if (!group || !isParticleOrigin(group)) return;
        byOrgan.set(group, [...(byOrgan.get(group) ?? []), bakedGeometry(node, frame)]);
      });
      disposeObject3D(scene);
      return byOrgan;
    },
    (error: unknown) => {
      organs = null;
      throw error;
    },
  );
  return organs;
}
