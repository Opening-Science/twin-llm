"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import { Box3, type Group, type Object3D, PMREMGenerator, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

import { disposeObject3D } from "../dispose-object";

import { beatScale, type ObjectMotion } from "./recap-motion";

/**
 * One Blender object in its card (#1018): the heart beats at the period's
 * resting rate, the dumbbells lift. Loaded only when the card is on screen,
 * scaled to fit, lit by an environment made in code (three's room, through
 * PMREM: no HDR file, nothing fetched). A failed load leaves the still.
 */

/** The scene's reflections: a soft room made in code, so metal reads as metal. */
export const RoomLight = () => {
  const get = useThree((state) => state.get);
  useEffect(() => {
    const { gl, scene } = get();
    const pmrem = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = pmrem.fromScene(room, 0.04);
    scene.environment = target.texture;
    return () => {
      scene.environment = null;
      target.dispose();
      room.dispose();
      pmrem.dispose();
    };
  }, [get]);
  return null;
};

const Moving = ({
  object,
  motion,
}: Readonly<{ object: Object3D; motion: ObjectMotion }>) => {
  const group = useRef<Group>(null);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const t = clock.getElapsedTime();
    if (motion.kind === "beat") {
      g.scale.setScalar(beatScale(t, motion.bpm));
      g.rotation.y = Math.sin(t * 0.4) * 0.35;
    } else if (motion.kind === "turn") {
      g.rotation.y = t * 0.35;
      g.rotation.x = Math.sin(t * 0.3) * 0.12;
    } else {
      g.position.y = Math.sin(t * 2.2) * 0.12;
      g.rotation.z = Math.sin(t * 2.2) * 0.12;
      g.rotation.y = t * 0.5;
    }
  });
  return (
    <group ref={group}>
      <primitive object={object} />
    </group>
  );
};

/** Centres and scales an object to `across` units; the same result however often it runs. */
export const fitted = (object: Object3D, across = 2.2): Object3D => {
  object.position.set(0, 0, 0);
  object.scale.setScalar(1);
  object.updateMatrixWorld(true);
  const box = new Box3().setFromObject(object);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  const scale = across / Math.max(size.x, size.y, size.z, 1e-6);
  object.position.sub(centre.multiplyScalar(scale));
  object.scale.setScalar(scale);
  return object;
};

/** Loads a GLB once; disposes it when the card goes. */
export const useGlb = (src: string, onFail: () => void): Object3D | null => {
  const [object, setObject] = useState<Object3D | null>(null);
  const fail = useRef(onFail);
  useEffect(() => {
    fail.current = onFail;
  }, [onFail]);
  useEffect(() => {
    let cancelled = false;
    let loaded: Object3D | null = null;
    new GLTFLoader()
      .loadAsync(src)
      .then((gltf) => {
        loaded = gltf.scene;
        if (cancelled) disposeObject3D(gltf.scene);
        else setObject(gltf.scene);
      })
      .catch(() => {
        if (!cancelled) fail.current();
      });
    return () => {
      cancelled = true;
      if (loaded) disposeObject3D(loaded);
    };
  }, [src]);
  return object;
};

const Fitted = ({
  object,
  motion,
}: Readonly<{ object: Object3D; motion: ObjectMotion }>) => {
  const [ready] = useState(() => fitted(object));
  return <Moving object={ready} motion={motion} />;
};

export const RecapObjectScene = ({
  src,
  motion,
  onFail,
  onReady,
}: Readonly<{
  src: string;
  motion: ObjectMotion;
  onFail: () => void;
  onReady: () => void;
}>) => {
  const object = useGlb(src, onFail);
  if (object === null) return null;
  return (
    <Canvas
      className="recap-object-scene"
      camera={{ position: [0, 0.2, 3.6], fov: 38 }}
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true }}
      onCreated={({ gl }) => {
        gl.setClearAlpha(0);
        onReady();
      }}
    >
      <RoomLight />
      <ambientLight intensity={0.25} />
      <directionalLight position={[2, 3, 4]} intensity={1.2} />
      <Fitted object={object} motion={motion} />
    </Canvas>
  );
};
