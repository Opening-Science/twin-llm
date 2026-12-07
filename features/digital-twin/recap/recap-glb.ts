"use client";

import { useEffect, useRef, useState } from "react";
import { type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

import { disposeObject3D } from "../dispose-object";

/**
 * Loads one of Blender's recap objects (#1018) once, and disposes it when
 * its card goes. A missing or broken file calls `onFail`, so the card keeps
 * its still: GLBs never go into git (#614), so a checkout without the local
 * file shows the still.
 */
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
