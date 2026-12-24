import {
  Box3,
  Color,
  type Group,
  SRGBColorSpace,
  Mesh,
  MeshPhysicalMaterial,
  type Object3D,
  type Plane,
  Vector3,
} from "three";

import {
  CT_HEART_NAME,
  ctSmoothingFor,
  ctTissueFor,
  smoothCtSteps,
} from "./ct-reference-look";

/** Versioned by the pin, so a new build is never served from an old cache. */
export const ctReferenceUrl = (version: string): string =>
  `/api/anatomy/reference?v=${encodeURIComponent(version)}`;

const extrasOf = (object: Object3D): { name: string; system: string } | null => {
  for (let at: Object3D | null = object; at; at = at.parent) {
    const extras = at.userData as { name?: unknown; system?: unknown };
    if (typeof extras.name === "string" && typeof extras.system === "string") {
      return { name: extras.name, system: extras.system };
    }
  }
  return null;
};

/**
 * Readies the pinned s0859 build for the CT reference view, in place: each
 * part gets its tissue (refine.py's colours) and its CT slice steps smoothed,
 * the scan's +Y-up, +Z-anterior frame turns into the scene's +Z up with the
 * front to -Y (as the bodies face), and it stands centred on the floor. Its
 * own CT frame and size are kept: nothing is fitted to a body.
 *
 * Every material clips against `clip` (the sweep). Returns the heart, the
 * heart focus's target, when the build has one.
 */
export const prepareCtReference = (
  root: Group,
  clip: readonly Plane[],
): { heart: Object3D | null; parts: number } => {
  const materials = new Map<string, MeshPhysicalMaterial>();
  let heart: Object3D | null = null;
  let parts = 0;
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const extras = extrasOf(object);
    const name = extras?.name ?? object.name;
    const system = extras?.system ?? "skeletal";
    const look = ctTissueFor(name, system);
    let material = materials.get(look.key);
    if (!material) {
      material = new MeshPhysicalMaterial({
        color: new Color().setRGB(...look.rgb, SRGBColorSpace),
        roughness: look.roughness,
        metalness: 0,
        clearcoat: look.clearcoat,
        clearcoatRoughness: 0.2,
        clippingPlanes: [...clip],
      });
      material.name = `ct-${look.key}`;
      materials.set(look.key, material);
    }
    const old = object.material as { dispose?: () => void } | { dispose?: () => void }[];
    for (const each of Array.isArray(old) ? old : [old]) each.dispose?.();
    const smoothed = smoothCtSteps(object.geometry, ctSmoothingFor(system));
    if (smoothed !== object.geometry) object.geometry.dispose();
    Object.assign(object, {
      material,
      geometry: smoothed,
      castShadow: false,
      receiveShadow: false,
      userData: { ...object.userData, ctPart: { name, system } },
    });
    parts += 1;
    if (name === CT_HEART_NAME) heart = object;
  });
  // +Y up and +Z front (the build) → +Z up and -Y front (the scene).
  root.rotation.set(Math.PI / 2, 0, 0);
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root);
  const centre = box.getCenter(new Vector3());
  root.position.set(-centre.x, -centre.y, -box.min.z);
  root.updateMatrixWorld(true);
  return { heart, parts };
};

/** The sweep's line: from above the top down to below the feet, eased. */
export const ctSweepHeight = (box: Box3, progress: number): number => {
  const t = Math.min(1, Math.max(0, progress));
  const eased = 1 - (1 - t) ** 3;
  const top = box.max.z + 0.01;
  const bottom = box.min.z - 0.01;
  return top + (bottom - top) * eased;
};

/** Whether the status says the pinned build is here; false for an older or odd status. */
export const parseCtReferenceStatus = (value: unknown): boolean =>
  Boolean(value) &&
  typeof value === "object" &&
  (value as { ctReference?: unknown }).ctReference === true;

/** Only the female demo body gets the CT reference view, and only where the build is here. */
export const ctReferenceAvailable = ({
  demo,
  sex,
  installed,
}: Readonly<{
  demo: boolean;
  sex: "male" | "female" | null;
  installed: boolean;
}>): boolean => demo && sex === "female" && installed;
