import { expect, test } from "bun:test";
import { Box3, OrthographicCamera, Vector3 } from "three";

import {
  applyYourDayCameraPose,
  ORGAN_ZOOM,
  yourDayCameraPose,
  yourDayOrganPose,
  yourDayRegionPose,
} from "./your-day-camera";

test("a clicked organ is framed at its centre, from the same angle, zoomed to its size", () => {
  const body = new Box3(new Vector3(-0.3, 0, -0.15), new Vector3(0.3, 1.8, 0.15));
  const current = {
    target: new Vector3(0, 0.9, 0),
    offset: new Vector3(1, 0, 3),
    zoomScale: 1,
  };
  const liver = new Box3(new Vector3(-0.15, 1.1, -0.05), new Vector3(0.1, 1.25, 0.1));
  const pose = yourDayOrganPose(current, liver, body);
  expect(pose.target.toArray()).toEqual(liver.getCenter(new Vector3()).toArray());
  expect(pose.offset.toArray()).toEqual([1, 0, 3]);
  // Longest side 0.25 m: 0.45 × 1.8 / 0.25.
  expect(pose.zoomScale).toBeCloseTo(3.24);
  expect(pose.offset).not.toBe(current.offset);
});

test("the same organ zooms as far in Your Twin's z-up world as in the y-up atlas", () => {
  // After Your Twin, the atlas sits in the scan's frame: height along z, depth along y.
  const body = new Box3(new Vector3(-0.3, -0.15, 0), new Vector3(0.3, 0.15, 1.8));
  const current = { target: new Vector3(), offset: new Vector3(0, -3, 0), zoomScale: 1 };
  const liver = new Box3(new Vector3(-0.15, -0.05, 1.1), new Vector3(0.1, 0.1, 1.25));
  expect(yourDayOrganPose(current, liver, body).zoomScale).toBeCloseTo(3.24);
});

test("zooming out moves evenly on screen: no snap at the end", () => {
  const camera = new OrthographicCamera(-1, 1, 1, -1);
  const target = new Vector3();
  const close = {
    target: new Vector3(0, 1.2, 0),
    offset: new Vector3(0, 0, 3),
    zoomScale: 5,
  };
  const home = {
    target: new Vector3(0, 0.9, 0),
    offset: new Vector3(0, 0, 3),
    zoomScale: 1,
  };
  const zooms = [0, 0.25, 0.5, 0.75, 1].map((progress) => {
    applyYourDayCameraPose(camera, target, 1, close, home, progress);
    return camera.zoom;
  });
  expect(zooms[0]).toBeCloseTo(5);
  expect(zooms[4]).toBeCloseTo(1);
  // Linear zoom would leave most of the change to the last quarter; geometric
  // zoom spreads the ratio evenly around the middle.
  const ratio = (a: number, b: number) => zooms[a]! / zooms[b]!;
  expect(ratio(1, 2)).toBeCloseTo(ratio(2, 3), 5);
  expect(target.toArray()).toEqual(home.target.toArray());
});

test("small organs stop at the zoom cap, whole-body structures stay at the body fit", () => {
  const body = new Box3(new Vector3(-0.3, 0, -0.15), new Vector3(0.3, 1.8, 0.15));
  const current = { target: new Vector3(), offset: new Vector3(0, 0, 3), zoomScale: 1 };
  const kidney = new Box3(new Vector3(0, 1, 0), new Vector3(0.05, 1.11, 0.04));
  expect(yourDayOrganPose(current, kidney, body).zoomScale).toBe(ORGAN_ZOOM.max);
  expect(yourDayOrganPose(current, body, body).zoomScale).toBe(ORGAN_ZOOM.min);
  const empty = new Box3(new Vector3(0, 1, 0), new Vector3(0, 1, 0));
  expect(yourDayOrganPose(current, empty, body).zoomScale).toBe(ORGAN_ZOOM.min);
});

test("eases into an organ without changing the orbit angle, then arcs back to full body", () => {
  const body = new Box3(new Vector3(-2, 0, -1), new Vector3(2, 10, 1));
  const camera = new OrthographicCamera(-1, 1, 1, -1);
  const target = new Vector3(0, 5, 0);
  const offset = new Vector3(4, 2, 6);
  const bodyZoom = 2;
  Object.assign(camera, { zoom: bodyZoom });
  camera.position.copy(target).add(offset);

  const start = yourDayCameraPose(camera, target, bodyZoom);
  const heartPose = yourDayRegionPose(start, body, "heart");
  applyYourDayCameraPose(camera, target, bodyZoom, start, heartPose, 0.5);
  // Halfway: the geometric mean of 1× and 4×, and the heart half as far from
  // the middle of the view on screen as it started.
  expect(camera.zoom).toBeCloseTo(bodyZoom * 2);
  const onScreen = (zoom: number, from: Vector3) =>
    heartPose.target.clone().sub(from).multiplyScalar(zoom);
  expect(onScreen(camera.zoom, target).y).toBeCloseTo(
    onScreen(bodyZoom, start.target).y / 2,
  );
  applyYourDayCameraPose(camera, target, bodyZoom, start, heartPose, 1);
  const heart = target.clone();
  expect(heart.y).toBeGreaterThan(7);
  expect(camera.zoom).toBeGreaterThan(2);
  expect(camera.position.clone().sub(target).distanceTo(offset)).toBeLessThan(1e-8);

  const focused = yourDayCameraPose(camera, target, bodyZoom);
  applyYourDayCameraPose(
    camera,
    target,
    bodyZoom,
    focused,
    yourDayRegionPose(focused, body, "pancreas"),
    1,
  );
  expect(target.y).toBeLessThan(heart.y);
  expect(target.y).toBeGreaterThan(6);
  expect(body.containsPoint(target)).toBe(true);

  camera.position.copy(target).add(new Vector3(0, 0, -11));
  const behind = yourDayCameraPose(camera, target, bodyZoom);
  const fullBody = yourDayRegionPose(behind, body);
  applyYourDayCameraPose(camera, target, bodyZoom, behind, fullBody, 0.5);
  expect(camera.position.distanceTo(target)).toBeCloseTo(11);
  // 4× back to 1×, geometrically: 2× halfway, not a linear 2.5×.
  expect(camera.zoom).toBeCloseTo(bodyZoom * 2);
  applyYourDayCameraPose(camera, target, bodyZoom, behind, fullBody, 1);
  expect(target.toArray()).toEqual([0, 5, 0]);
  expect(camera.position.toArray()).toEqual([0, 5, 11]);
  expect(camera.zoom).toBe(2);
});
