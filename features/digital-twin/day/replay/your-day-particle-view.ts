import { type Group, Matrix4, OrthographicCamera } from "three";

export function createYourDayParticleView() {
  const camera = new OrthographicCamera();
  const placement = new Matrix4();
  const listeners = new Set<() => void>();
  let visible = false;
  let ready = false;

  return {
    publish(source: OrthographicCamera, anchor: Group, vesselsVisible: boolean) {
      source.updateMatrixWorld();
      anchor.updateWorldMatrix(true, false);
      if (
        ready &&
        visible === vesselsVisible &&
        camera.matrixWorld.equals(source.matrixWorld) &&
        camera.projectionMatrix.equals(source.projectionMatrix) &&
        placement.equals(anchor.matrixWorld)
      )
        return;
      ready = true;
      visible = vesselsVisible;
      camera.copy(source, false);
      placement.copy(anchor.matrixWorld);
      for (const listener of listeners) listener();
    },
    apply(target: OrthographicCamera, anchor: Group) {
      if (!ready) return;
      target.copy(camera, false);
      anchor.matrix.copy(placement);
      Object.assign(anchor, { matrixWorldNeedsUpdate: true });
    },
    vesselsVisible: () => visible,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type YourDayParticleView = ReturnType<typeof createYourDayParticleView>;
