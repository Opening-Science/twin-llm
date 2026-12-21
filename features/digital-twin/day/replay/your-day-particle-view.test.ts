import { expect, test } from "bun:test";
import { Group, OrthographicCamera, PerspectiveCamera, Vector3 } from "three";

import { createYourDayParticleView } from "./your-day-particle-view";

test("the overlay tracks the body projection through a scan camera handoff", () => {
  const view = createYourDayParticleView();
  const orthographic = new OrthographicCamera(-1.5, 1.5, 2.5, -2.5, 0.1, 100);
  const perspective = new PerspectiveCamera(45, 1.2, 0.1, 100);
  const atlasFit = new Group();
  const bodyAnchor = new Group();
  atlasFit.add(bodyAnchor);
  atlasFit.position.set(0.2, -0.4, 0.1);
  atlasFit.rotation.y = 0.3;
  atlasFit.scale.setScalar(1.2);
  const particleAnchor = new Group();
  Object.assign(particleAnchor, { matrixAutoUpdate: false });
  const marker = new Vector3(0.1, 0.3, -0.2);
  expect(view.vesselsVisible()).toBe(false);
  expect(view.apply(particleAnchor)).toBeNull();

  for (const bodyCamera of [orthographic, perspective, orthographic]) {
    for (const zoom of [1, 2]) {
      bodyCamera.position.set(zoom === 1 ? 0 : 3, 1, 4);
      bodyCamera.lookAt(0, 0, 0);
      bodyCamera.zoom = zoom;
      bodyCamera.updateProjectionMatrix();
      view.publish(bodyCamera, bodyAnchor, true);
      const particleCamera = view.apply(particleAnchor)!;
      particleAnchor.updateMatrixWorld();

      expect(particleCamera.type).toBe(bodyCamera.type);
      const body = marker
        .clone()
        .applyMatrix4(bodyAnchor.matrixWorld)
        .project(bodyCamera);
      const particle = marker
        .clone()
        .applyMatrix4(particleAnchor.matrixWorld)
        .project(particleCamera);
      expect(particle.distanceTo(body)).toBeLessThan(1e-10);
    }
  }
  expect(view.vesselsVisible()).toBe(true);
});

test("the overlay ignores repeated body draws and wakes for view or vessel changes", () => {
  const view = createYourDayParticleView();
  const camera = new OrthographicCamera();
  const anchor = new Group();
  let updates = 0;
  const unsubscribe = view.subscribe(() => updates++);

  view.publish(camera, anchor, true);
  view.publish(camera, anchor, true);
  expect(updates).toBe(1);
  anchor.position.x = 1;
  view.publish(camera, anchor, true);
  expect(updates).toBe(2);
  view.publish(camera, anchor, false);
  expect(view.vesselsVisible()).toBe(false);
  expect(updates).toBe(3);

  unsubscribe();
  camera.position.z = 2;
  view.publish(camera, anchor, false);
  expect(updates).toBe(3);
});

test("the overlay hears when the body's vessels are fitted, once per change", () => {
  const view = createYourDayParticleView();
  let heard = 0;
  const stop = view.subscribe(() => (heard += 1));
  const warp = (point: Vector3) => void point.setY(point.y + 0.01);
  expect(view.warp()).toBeNull();
  view.setWarp(warp);
  view.setWarp(warp);
  expect(view.warp()).toBe(warp);
  view.setWarp(null);
  stop();
  expect([heard, view.warp()]).toEqual([2, null]);
});
