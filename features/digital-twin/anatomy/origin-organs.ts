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

/** An atlas's origin organs, each baked the first time a glow asks for it. */
export type OriginOrganSource = Readonly<{
  shapes: (origin: ParticleOrigin) => readonly BufferGeometry[];
  dispose: () => void;
}>;

/** The organ atlas the origins were read from, for a body without organ groups. */
const ORGAN_ATLAS = "hra-m";

/** A mesh's positions through `matrix` (into the particle frame), as plain floats, without its other attributes. */
function bakedGeometry(mesh: Mesh, matrix: Matrix4) {
  const source = mesh.geometry.getAttribute("position");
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
 * particles' vessels were fitted. An organ is baked only when a glow asks for
 * it, once, from where each organ rested when the source was made. Null
 * when no part is an origin (BodyParts3D).
 */
export function atlasOriginOrgans(
  root: Object3D,
  parts: readonly Readonly<{ mesh: Mesh; group: string | null }>[],
  rootToParticles: Matrix4,
): OriginOrganSource | null {
  // Each organ's place in the root, read now, while the body is whole: a
  // glow asking later (the body taken apart, organs still moving back) still
  // gets the resting place.
  root.updateMatrixWorld(true);
  const outOfRoot = root.matrixWorld.clone().invert();
  const byOrgan = new Map<ParticleOrigin, { mesh: Mesh; inRoot: Matrix4 }[]>();
  for (const { mesh, group } of parts) {
    if (!group || !isParticleOrigin(group)) continue;
    const inRoot = outOfRoot.clone().multiply(mesh.matrixWorld);
    byOrgan.set(group, [...(byOrgan.get(group) ?? []), { mesh, inRoot }]);
  }
  if (byOrgan.size === 0) return null;
  const baked = new Map<ParticleOrigin, BufferGeometry[]>();
  return {
    shapes(origin) {
      const done = baked.get(origin);
      if (done) return done;
      const shapes = (byOrgan.get(origin) ?? []).map(({ mesh, inRoot }) =>
        bakedGeometry(mesh, rootToParticles.clone().multiply(inRoot)),
      );
      baked.set(origin, shapes);
      return shapes;
    },
    dispose() {
      for (const shapes of baked.values()) for (const shape of shapes) shape.dispose();
      baked.clear();
    },
  };
}

/** Copies of `shapes` with every point moved by `move` (a vessel warp). */
export function movedShapes(
  shapes: readonly BufferGeometry[],
  move: (point: Vector3) => void,
): BufferGeometry[] {
  const point = new Vector3();
  return shapes.map((shape) => {
    const copy = shape.clone();
    const positions = copy.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      move(point.fromBufferAttribute(positions, i));
      positions.setXYZ(i, point.x, point.y, point.z);
    }
    return copy;
  });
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
        byOrgan.set(group, [
          ...(byOrgan.get(group) ?? []),
          bakedGeometry(node, frame.clone().multiply(node.matrixWorld)),
        ]);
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
