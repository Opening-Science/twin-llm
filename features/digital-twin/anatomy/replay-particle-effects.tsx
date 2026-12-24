"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Mesh, MeshBasicMaterial } from "three";
import { type GLTF } from "three/addons/loaders/GLTFLoader.js";

import { type ReplayParticleModel } from "../day/replay/your-day-particle-model";
import { disposeObject3D } from "../dispose-object";
import { useTwinPalette } from "../use-twin-palette";
import { createGlucoseFlow, type GlucoseStatus } from "./glucose-flow";
import { SCAN_RENDER_ORDER } from "./depth-prepass";
import { loadVesselParticleAsset } from "./load-vessel-particle-asset";
import { loadOriginOrgans } from "./origin-organs";
import { createReplayParticleFlow } from "./replay-particle-flow";
import { type VesselWarp } from "./standalone-vasculature";

type Layer = ReturnType<typeof createReplayParticleFlow>;

/** How solid a glowing origin organ is drawn, under its particles. */
const ORIGIN_GLOW_OPACITY = 0.6;

function ReplayParticleLayer({
  asset,
  model,
  warp,
  registerLayer,
}: Readonly<{
  asset: GLTF;
  model: ReplayParticleModel;
  warp: VesselWarp | null;
  registerLayer: (layer: Layer) => () => void;
}>) {
  const color = useTwinPalette()[model.color];
  const invalidate = useThree((state) => state.invalidate);
  const { kind, shape, origin, glow, speed = 1, density } = model;
  const [layer, setLayer] = useState<Layer | null>(null);
  useLayoutEffect(() => {
    const next = createReplayParticleFlow(asset, kind, shape, origin, warp);
    const unregister = registerLayer(next);
    setLayer(next);
    return () => {
      unregister();
      next.dispose();
      invalidate();
    };
  }, [asset, kind, shape, origin, warp, registerLayer, invalidate]);
  useLayoutEffect(() => {
    if (!layer) return;
    layer.setColor(color);
    layer.setDensity(density);
    layer.setSpeed(speed);
    invalidate();
  }, [layer, color, density, speed, invalidate]);
  useEffect(() => {
    if (!layer || !origin || !glow) return;
    const material = new MeshBasicMaterial({
      color,
      transparent: true,
      opacity: ORIGIN_GLOW_OPACITY,
      toneMapped: false,
    });
    const meshes: Mesh[] = [];
    let cancelled = false;
    loadOriginOrgans()
      .then((organs) => {
        if (cancelled) return;
        for (const geometry of organs.get(origin) ?? []) {
          const mesh = new Mesh(geometry, material);
          mesh.name = `OriginGlow:${origin}`;
          // Under the markers; a child of them, so it shows only while they do.
          mesh.renderOrder = SCAN_RENDER_ORDER;
          mesh.frustumCulled = false;
          layer.mesh.add(mesh);
          meshes.push(mesh);
        }
        layer.setGlow(material);
        invalidate();
      })
      .catch((error: unknown) => {
        console.warn("[anatomy] The origin organ could not be lit", error);
      });
    return () => {
      cancelled = true;
      // The organ shapes are shared and kept; only this layer's material goes.
      for (const mesh of meshes) mesh.removeFromParent();
      layer.setGlow(null);
      material.dispose();
      invalidate();
    };
  }, [layer, origin, glow, color, invalidate]);
  return layer ? <primitive object={layer.mesh} /> : null;
}

export function ReplayParticleEffects({
  models,
  onStatus,
  playing,
  reducedMotion,
  vesselsVisible,
  warp = null,
}: Readonly<{
  models: readonly ReplayParticleModel[];
  onStatus: (status: GlucoseStatus) => void;
  playing: boolean;
  reducedMotion: boolean;
  vesselsVisible: () => boolean;
  /** Where the vessels were fitted past their frame (`vesselWarpOf`). */
  warp?: VesselWarp | null;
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
      return;
    }
    const now = performance.now();
    if (lastFrame.current !== null) {
      const step = Math.min((now - lastFrame.current) / 1000, 0.1);
      for (const layer of layers.current) if (layer.mesh.visible) layer.update(step);
    }
    lastFrame.current = now;
    // Keep only the overlay drawing on the next display frame.
    invalidate();
  });

  return asset
    ? models.map((model) => (
        <ReplayParticleLayer
          key={`${model.kind}:${model.shape}:${model.origin ?? "authored"}:${model.glow === true}`}
          asset={asset}
          model={model}
          warp={warp}
          registerLayer={registerLayer}
        />
      ))
    : null;
}
