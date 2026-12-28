import { type Group, Matrix4, OrthographicCamera, PerspectiveCamera } from "three";

import { type OriginOrganSource } from "../../anatomy/origin-organs";
import { type VesselWarp } from "../../anatomy/standalone-vasculature";

export function createYourDayParticleView() {
  const orthographic = new OrthographicCamera();
  const perspective = new PerspectiveCamera();
  let camera: OrthographicCamera | PerspectiveCamera | null = null;
  const placement = new Matrix4();
  const listeners = new Set<() => void>();
  let visible = false;
  let warp: VesselWarp | null = null;
  let organs: OriginOrganSource | null = null;

  return {
    publish(
      source: OrthographicCamera | PerspectiveCamera,
      anchor: Group,
      vesselsVisible: boolean,
    ) {
      source.updateMatrixWorld();
      anchor.updateWorldMatrix(true, false);
      if (
        camera &&
        camera.type === source.type &&
        visible === vesselsVisible &&
        camera.matrixWorld.equals(source.matrixWorld) &&
        camera.projectionMatrix.equals(source.projectionMatrix) &&
        placement.equals(anchor.matrixWorld)
      )
        return;
      visible = vesselsVisible;
      camera =
        source instanceof PerspectiveCamera
          ? perspective.copy(source, false)
          : orthographic.copy(source, false);
      placement.copy(anchor.matrixWorld);
      for (const listener of listeners) listener();
    },
    apply(anchor: Group) {
      if (!camera) return null;
      anchor.matrix.copy(placement);
      Object.assign(anchor, { matrixWorldNeedsUpdate: true });
      return camera;
    },
    vesselsVisible: () => visible,
    /** How the particles bend past `placement` onto fitted vessels (`vesselWarpOf`). */
    setWarp(next: VesselWarp | null) {
      if (next === warp) return;
      warp = next;
      for (const listener of listeners) listener();
    },
    warp: () => warp,
    /** The origin organs of the atlas on screen, in the particles' frame (`atlasOriginOrgans`). */
    setOrgans(next: OriginOrganSource | null) {
      if (next === organs) return;
      organs = next;
      for (const listener of listeners) listener();
    },
    organs: () => organs,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type YourDayParticleView = ReturnType<typeof createYourDayParticleView>;
