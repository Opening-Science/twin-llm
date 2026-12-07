import { expect, test } from "bun:test";
import { Group, OrthographicCamera, Vector3 } from "three";

import { createYourDayParticleView } from "./your-day-particle-view";

test("the overlay projects an atlas point to the same screen position as the body", () => {
  const view = createYourDayParticleView();
  const bodyCamera = new OrthographicCamera(-150, 150, 250, -250, 0.1, 100);
  const particleCamera = new OrthographicCamera();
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

  for (const zoom of [170, 350]) {
    bodyCamera.position.set(zoom === 170 ? 0 : 3, 1, 4);
    bodyCamera.lookAt(0, 0, 0);
    Object.assign(bodyCamera, { zoom, right: zoom === 170 ? 150 : 100 });
    bodyCamera.updateProjectionMatrix();
    view.publish(bodyCamera, bodyAnchor, true);
    view.apply(particleCamera, particleAnchor);
    particleAnchor.updateMatrixWorld();

    const body = marker.clone().applyMatrix4(bodyAnchor.matrixWorld).project(bodyCamera);
    const particle = marker
      .clone()
      .applyMatrix4(particleAnchor.matrixWorld)
      .project(particleCamera);
    expect(particle.distanceTo(body)).toBeLessThan(1e-10);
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
