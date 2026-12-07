"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import { Box3, type Group, type Object3D, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { disposeObject3D } from "../dispose-object";

/**
 * One Blender object turning slowly in its card (#1018). Loaded only when
 * the card is on screen; scaled to fit a unit box so every object sits the
 * same size whatever its export scale. A failed load leaves the still.
 */

const Turning = ({ object }: Readonly<{ object: Object3D }>) => {
  const group = useRef<Group>(null);
  useFrame((_, delta) => {
    if (group.current) group.current.rotation.y += delta * 0.5;
  });
  return (
    <group ref={group}>
      <primitive object={object} />
    </group>
  );
};

const fitted = (object: Object3D): Object3D => {
  const box = new Box3().setFromObject(object);
  const size = box.getSize(new Vector3());
  const centre = box.getCenter(new Vector3());
  const scale = 2.2 / Math.max(size.x, size.y, size.z, 1e-6);
  object.position.sub(centre.multiplyScalar(scale));
  object.scale.setScalar(scale);
  return object;
};

export const RecapObjectScene = ({
  src,
  onFail,
}: Readonly<{ src: string; onFail: () => void }>) => {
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
        else setObject(fitted(gltf.scene));
      })
      .catch(() => {
        if (!cancelled) fail.current();
      });
    return () => {
      cancelled = true;
      if (loaded) disposeObject3D(loaded);
    };
  }, [src]);
  if (object === null) return null;
  return (
    <Canvas
      className="recap-object-scene"
      camera={{ position: [0, 0.3, 3.4], fov: 40 }}
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true, preserveDrawingBuffer: false }}
      onCreated={({ gl }) => gl.setClearAlpha(0)}
    >
      <ambientLight intensity={0.7} />
      <directionalLight position={[2, 3, 4]} intensity={1.6} />
      <directionalLight position={[-3, -1, -2]} intensity={0.5} />
      <Turning object={object} />
    </Canvas>
  );
};
