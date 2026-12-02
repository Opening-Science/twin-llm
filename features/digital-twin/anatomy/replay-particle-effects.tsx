"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type GLTF } from "three/addons/loaders/GLTFLoader.js";

import { type ReplayParticleModel } from "../day/replay/your-day-particle-model";
import { disposeObject3D } from "../dispose-object";
import { nextAutoRotateDelay } from "../frame-pacing";
import { useTwinPalette } from "../use-twin-palette";
import { createGlucoseFlow, type GlucoseStatus } from "./glucose-flow";
import { loadVesselParticleAsset } from "./load-vessel-particle-asset";
import { createReplayParticleFlow } from "./replay-particle-flow";

type Layer = ReturnType<typeof createReplayParticleFlow>;

function ReplayParticleLayer({
  asset,
  model,
  registerLayer,
}: Readonly<{
  asset: GLTF;
  model: ReplayParticleModel;
  registerLayer: (layer: Layer) => () => void;
}>) {
  const color = useTwinPalette()[model.color];
  const invalidate = useThree((state) => state.invalidate);
  const { kind, shape, density } = model;
  const [layer, setLayer] = useState<Layer | null>(null);
  useLayoutEffect(() => {
    const next = createReplayParticleFlow(asset, kind, shape);
    const unregister = registerLayer(next);
    setLayer(next);
    return () => {
      unregister();
      next.dispose();
      invalidate();
    };
  }, [asset, kind, shape, registerLayer, invalidate]);
  useLayoutEffect(() => {
    if (!layer) return;
    layer.mesh.material.color.set(color);
    layer.setDensity(density);
    invalidate();
  }, [layer, color, density, invalidate]);
  return layer ? <primitive object={layer.mesh} /> : null;
}

export function ReplayParticleEffects({
  models,
  onStatus,
  playing,
  reducedMotion,
  vesselsVisible,
}: Readonly<{
  models: readonly ReplayParticleModel[];
  onStatus: (status: GlucoseStatus) => void;
  playing: boolean;
  reducedMotion: boolean;
  vesselsVisible: () => boolean;
}>) {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const [asset, setAsset] = useState<GLTF | null>(null);
  const layers = useRef(new Set<Layer>());
  const registerLayer = useCallback((layer: Layer) => {
    const active = layers.current;
    active.add(layer);
    return () => {
      active.delete(layer);
    };
  }, []);
  const inView = useRef(true);
  const lastFrame = useRef<number | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let owned: GLTF | null = null;
    onStatus("loading");
    loadVesselParticleAsset(controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) {
          if (loaded) disposeObject3D(loaded.scene);
          return;
        }
        if (!loaded) {
          onStatus("missing");
          return;
        }
        owned = loaded;
        const flow = createGlucoseFlow(loaded.scene, loaded.animations);
        flow.dispose();
        if (
          !flow.particleNodes.some((node) => "isMesh" in node && node.isMesh === true)
        ) {
          throw new Error("The authored particle mesh is missing.");
        }
        setAsset(loaded);
        onStatus("ready");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.error("[anatomy] Replay particles could not be loaded", error);
        onStatus("error");
      });
    return () => {
      controller.abort();
      if (owned) disposeObject3D(owned.scene);
      onStatus("idle");
    };
  }, [onStatus]);

  useEffect(() => {
    const onVisibility = () => {
      lastFrame.current = null;
      if (!document.hidden) invalidate();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            inView.current = entries.some((entry) => entry.isIntersecting);
            lastFrame.current = null;
            if (inView.current) invalidate();
          });
    observer?.observe(gl.domElement);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
    };
  }, [gl, invalidate]);

  useEffect(() => {
    lastFrame.current = null;
    invalidate();
  }, [playing, reducedMotion, invalidate]);

  useFrame(() => {
    const visible = vesselsVisible();
    let hasParticles = false;
    for (const layer of layers.current) {
      if (layer.setVesselsVisible(visible)) hasParticles = true;
    }
    if (
      !hasParticles ||
      !playing ||
      reducedMotion ||
      !inView.current ||
      document.hidden
    ) {
      lastFrame.current = null;
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
      return;
    }
    const now = performance.now();
    if (lastFrame.current !== null) {
      const step = Math.min((now - lastFrame.current) / 1000, 0.1);
      for (const layer of layers.current) if (layer.mesh.visible) layer.update(step);
    }
    lastFrame.current = now;
    if (timer.current === null) {
      const delay = nextAutoRotateDelay({
        lastDrawMs: now,
        nowMs: performance.now(),
        visible: true,
      });
      timer.current = window.setTimeout(() => {
        timer.current = null;
        invalidate();
      }, delay ?? 0);
    }
  });

  return asset
    ? models.map((model) => (
        <ReplayParticleLayer
          key={`${model.kind}:${model.shape}`}
          asset={asset}
          model={model}
          registerLayer={registerLayer}
        />
      ))
    : null;
}
