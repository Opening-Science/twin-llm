"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { type Box3, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from "three";
import { type OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { fitCameraToBox } from "./scan-scene";

export const HEART_FOCUS_SECONDS = 0.65;
export const BODY_RESET_SECONDS = 0.85;

/**
 * heart: a padded sphere round the box; body: the usual full-body framing;
 * whole: the whole box seen from the front, as large as the view allows (the
 * take-apart layers and grid, which are far wider than a body).
 */
export type CameraFocusRequest = Readonly<{
  kind: "heart" | "body" | "whole";
  box: Box3;
  /** Body only: go back exactly to this camera (where it was before the twin came apart). */
  pose?: Readonly<{ position: Vector3; target: Vector3 }>;
}>;

export type CameraFocus = Readonly<{
  fromPosition: Vector3;
  fromTarget: Vector3;
  position: Vector3;
  target: Vector3;
  orbit?: boolean;
}>;

/** Fit a padded heart sphere using the narrower field of view, preserving the viewing angle. */
export const heartCameraFocus = (
  camera: PerspectiveCamera,
  controls: OrbitControls,
  box: Box3,
): CameraFocus => {
  const target = box.getCenter(new Vector3());
  const radius = box.getSize(new Vector3()).length() / 2;
  const halfVertical = MathUtils.degToRad(camera.getEffectiveFOV()) / 2;
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * camera.aspect);
  const distance = MathUtils.clamp(
    (radius * 1.25) / Math.sin(Math.min(halfVertical, halfHorizontal)),
    controls.minDistance,
    controls.maxDistance,
  );
  const direction = camera.position.clone().sub(controls.target).normalize();
  return {
    fromPosition: camera.position.clone(),
    fromTarget: controls.target.clone(),
    position: target.clone().addScaledVector(direction, distance),
    target,
  };
};

/** The whole box from the front (the scene is +Z up, facing −Y), filling the view with a small margin. */
export const wholeBoxFocus = (
  camera: PerspectiveCamera,
  controls: OrbitControls,
  box: Box3,
  // About 3% clear on each side at the widest, and a little more for arms
  // and hands that reach past the boxes the layers are measured by.
  margin = 1.14,
): CameraFocus => {
  const target = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const halfVertical = MathUtils.degToRad(camera.getEffectiveFOV()) / 2;
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * camera.aspect);
  const distance =
    Math.max(size.z / 2 / Math.tan(halfVertical), size.x / 2 / Math.tan(halfHorizontal)) *
      margin +
    size.y / 2;
  return {
    fromPosition: camera.position.clone(),
    fromTarget: controls.target.clone(),
    position: target.clone().add(new Vector3(0, -distance, 0)),
    target,
    orbit: true,
  };
};

/** Compute the normal full-body framing without moving the live camera yet. */
export const bodyCameraFocus = (
  camera: PerspectiveCamera,
  controls: OrbitControls,
  box: Box3,
): CameraFocus => {
  const fitted = camera.clone();
  const target = fitCameraToBox(fitted, box);
  return {
    fromPosition: camera.position.clone(),
    fromTarget: controls.target.clone(),
    position: fitted.position.clone(),
    target,
    orbit: true,
  };
};

export const applyHeartFocus = (
  camera: PerspectiveCamera,
  controls: OrbitControls,
  focus: CameraFocus,
  progress: number,
): void => {
  const t = MathUtils.clamp(progress, 0, 1);
  const eased = t * t * (3 - 2 * t);
  controls.target.lerpVectors(focus.fromTarget, focus.target, eased);
  if (focus.orbit) {
    // Follow an arc while pulling back, rather than cutting through the body from behind.
    const from = focus.fromPosition.clone().sub(focus.fromTarget);
    const to = focus.position.clone().sub(focus.target);
    const distance = MathUtils.lerp(from.length(), to.length(), eased);
    const rotation = new Quaternion().setFromUnitVectors(
      from.normalize(),
      to.normalize(),
    );
    from.applyQuaternion(new Quaternion().slerp(rotation, eased));
    camera.position.copy(controls.target).addScaledVector(from, distance);
  } else {
    camera.position.lerpVectors(focus.fromPosition, focus.position, eased);
  }
  const damping = controls.enableDamping;
  Object.assign(controls, { enableDamping: false, autoRotate: false });
  controls.update(0);
  Object.assign(controls, { enableDamping: damping });
};

/** Development only: each camera fit, for page checks (tools/page-shots/apart-probe.mjs). */
const focusLog = (entry: Record<string, unknown>) => {
  if (process.env.NODE_ENV !== "development") return;
  const list = (window as { __focusLog?: unknown[] }).__focusLog ?? [];
  list.push({ ...entry, at: Math.round(performance.now()) });
  Object.assign(window, { __focusLog: list });
};

/** Frame the heart or return to the body; clearing a request cancels without snapping. */
export const HeartFocus = ({
  request,
  getControls,
  reducedMotion,
}: Readonly<{
  request: CameraFocusRequest | null;
  getControls: () => OrbitControls | null;
  reducedMotion: boolean;
}>) => {
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const transition = useRef<{ focus: CameraFocus; elapsed: number } | null>(null);
  const done = useRef(false);
  // Development only: the live camera on any atlas, for page checks (tools/page-shots).
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    Object.assign(window, { __twinCamera: camera });
  }, [camera]);
  useEffect(() => {
    focusLog({
      event: "request",
      kind: request?.kind ?? null,
      pose: Boolean(request?.pose),
      box: request?.box.getSize(new Vector3()).toArray(),
      replaced: transition.current !== null && !done.current,
    });
    transition.current = null;
    done.current = false;
    invalidate();
  }, [request, invalidate]);
  // The whole view, and the body view after it, refit when the stage widens
  // or narrows under them (the twin taken apart, and back to 0), from wherever
  // the camera is: back at 0 the body is framed as it was before.
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  const wholeRequest =
    request?.kind === "whole" || (request?.kind === "body" && !request.pose);
  useEffect(() => {
    if (!wholeRequest) return;
    focusLog({
      event: "refit",
      width,
      height,
      replaced: transition.current !== null && !done.current,
    });
    transition.current = null;
    done.current = false;
    invalidate();
  }, [wholeRequest, width, height, invalidate]);
  useFrame((_, delta) => {
    if (!request || done.current || !(camera instanceof PerspectiveCamera)) return;
    const controls = getControls();
    if (!controls) return;
    if (!transition.current) {
      const damping = controls.enableDamping;
      Object.assign(controls, { enableDamping: false, autoRotate: false });
      controls.update(0);
      Object.assign(controls, { enableDamping: damping });
      transition.current = {
        focus: request.pose
          ? {
              fromPosition: camera.position.clone(),
              fromTarget: controls.target.clone(),
              position: request.pose.position.clone(),
              target: request.pose.target.clone(),
              orbit: true,
            }
          : request.kind === "heart"
            ? heartCameraFocus(camera, controls, request.box)
            : request.kind === "whole"
              ? wholeBoxFocus(camera, controls, request.box)
              : bodyCameraFocus(camera, controls, request.box),
        elapsed: 0,
      };
      const f = transition.current.focus;
      focusLog({
        event: "start",
        kind: request.kind,
        aspect: camera.aspect,
        fov: camera.getEffectiveFOV(),
        zoom: camera.zoom,
        view: camera.view ? { ...camera.view } : null,
        canvas: [width, height],
        distance: f.position.distanceTo(f.target),
        position: f.position.toArray(),
      });
    }
    const next = transition.current;
    // The whole view follows the stage as it widens or narrows under it.
    if (request.kind === "whole") {
      const fresh = wholeBoxFocus(camera, controls, request.box);
      next.focus = {
        ...next.focus,
        position: fresh.position,
        target: fresh.target,
      };
    }
    next.elapsed += Math.min(delta, 0.05);
    const duration = request.kind === "heart" ? HEART_FOCUS_SECONDS : BODY_RESET_SECONDS;
    const progress = reducedMotion ? 1 : Math.min(1, next.elapsed / duration);
    applyHeartFocus(camera, controls, next.focus, progress);
    done.current = progress === 1;
    if (done.current)
      focusLog({
        event: "done",
        kind: request.kind,
        aspect: camera.aspect,
        canvas: [width, height],
        position: camera.position.toArray(),
        distance: camera.position.distanceTo(controls.target),
      });
    if (!done.current) invalidate();
  });
  return null;
};
