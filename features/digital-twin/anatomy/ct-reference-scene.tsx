"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box3,
  type Group,
  type Object3D,
  type PerspectiveCamera,
  Plane,
  Vector3,
} from "three";
import { type OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { disposeObject3D } from "../dispose-object";
import { FloorPool } from "../floor-pool";
import { FitZUpCamera, ScanOrbitControls } from "../scan-scene";
import { ctSweepHeight, prepareCtReference } from "./ct-reference";
import { loadAtlasGltf } from "./load-atlas";

/** As long as the Body ↔ Organs sweep (#985). */
const SWEEP_SECONDS = 1.2;

/**
 * The female demo's CT reference view (option a): the pinned s0859 build
 * whole, bones and organs, in its own CT frame and size, not fitted to the
 * body. It arrives with a line sweeping down (all at once with reduced
 * motion), turns like the body does, and hands its heart up for the heart
 * focus. The body and the atlas are not drawn meanwhile.
 */
export const CtReferenceScene = ({
  url,
  camera,
  dark,
  resetKey,
  autoRotate,
  reducedMotion,
  onUserRotate,
  onControls,
  onScene,
  onHeart,
  onReady,
  onError,
}: Readonly<{
  url: string;
  camera: PerspectiveCamera;
  dark: boolean;
  resetKey: number;
  autoRotate: boolean;
  reducedMotion: boolean;
  onUserRotate: () => void;
  onControls: (controls: OrbitControls | null) => void;
  onScene: (scene: Group | null) => void;
  onHeart: (heart: Object3D | null) => void;
  onReady: () => void;
  onError: () => void;
}>) => {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const plane = useMemo(() => new Plane(new Vector3(0, 0, 1), 0), []);
  const [scene, setScene] = useState<Group | null>(null);
  const [target, setTarget] = useState<Vector3 | null>(null);
  const sweep = useRef<{ box: Box3; elapsed: number } | null>(null);

  useEffect(() => {
    const was = gl.localClippingEnabled;
    Object.assign(gl, { localClippingEnabled: true });
    return () => {
      Object.assign(gl, { localClippingEnabled: was });
    };
  }, [gl]);

  useEffect(() => {
    let cancelled = false;
    let loaded: Group | null = null;
    void loadAtlasGltf(
      url,
      () => undefined,
      () => cancelled,
    )
      .then((gltf) => {
        if (cancelled) {
          disposeObject3D(gltf.scene);
          return;
        }
        const { heart } = prepareCtReference(gltf.scene, [plane]);
        loaded = gltf.scene;
        const box = new Box3().setFromObject(gltf.scene);
        sweep.current = { box, elapsed: reducedMotion ? SWEEP_SECONDS : 0 };
        plane.set(plane.normal, -ctSweepHeight(box, reducedMotion ? 1 : 0));
        setScene(gltf.scene);
        onScene(gltf.scene);
        onHeart(heart);
        onReady();
        invalidate();
      })
      .catch(() => {
        if (cancelled) return;
        onScene(null);
        onHeart(null);
        onError();
      });
    return () => {
      cancelled = true;
      onScene(null);
      onHeart(null);
      if (loaded) disposeObject3D(loaded);
    };
    // reducedMotion is read once, when the build arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, plane, onScene, onHeart, onReady, onError, invalidate]);

  useFrame((_, delta) => {
    const run = sweep.current;
    if (!run || run.elapsed >= SWEEP_SECONDS) return;
    const elapsed = Math.min(SWEEP_SECONDS, run.elapsed + delta);
    sweep.current = { box: run.box, elapsed };
    // Everything above the line shows: the CT arrives from the top down.
    plane.set(plane.normal, -ctSweepHeight(run.box, elapsed / SWEEP_SECONDS));
    invalidate();
  });

  if (!scene) return null;
  return (
    <>
      <FitZUpCamera
        object={scene}
        camera={camera}
        resetKey={resetKey}
        onTarget={setTarget}
      />
      {target ? (
        <ScanOrbitControls
          camera={camera}
          target={target}
          autoRotate={autoRotate}
          onUserRotate={onUserRotate}
          onControls={onControls}
          walk={false}
        />
      ) : null}
      <primitive object={scene} />
      <FloorPool object={scene} dark={dark} />
    </>
  );
};
