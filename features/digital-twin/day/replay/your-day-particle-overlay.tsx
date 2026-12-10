"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { type Group, OrthographicCamera } from "three";

import { type GlucoseStatus } from "../../anatomy/glucose-flow";
import { ReplayParticleEffects } from "../../anatomy/replay-particle-effects";
import { type ReplayParticleModel } from "./your-day-particle-model";
import { type YourDayParticleView } from "./your-day-particle-view";

type OverlayProps = Readonly<{
  view: YourDayParticleView;
  models: readonly ReplayParticleModel[];
  onStatus: (status: GlucoseStatus) => void;
  playing: boolean;
  reducedMotion: boolean;
}>;

function ParticleScene({ view, onStatus, ...effect }: OverlayProps) {
  const placement = useRef<Group>(null);
  const invalidate = useThree((state) => state.invalidate);
  const canvas = useThree((state) => state.gl.domElement);
  useEffect(() => view.subscribe(invalidate), [view, invalidate]);
  useEffect(() => {
    const onLost = (event: Event) => {
      event.preventDefault();
      onStatus("error");
    };
    canvas.addEventListener("webglcontextlost", onLost);
    return () => canvas.removeEventListener("webglcontextlost", onLost);
  }, [canvas, onStatus]);

  useFrame(({ camera }) => {
    if (camera instanceof OrthographicCamera && placement.current)
      view.apply(camera, placement.current);
  }, -1);

  return (
    <group ref={placement} matrixAutoUpdate={false}>
      <ReplayParticleEffects
        {...effect}
        onStatus={onStatus}
        vesselsVisible={view.vesselsVisible}
      />
    </group>
  );
}

export function YourDayParticleOverlay(props: OverlayProps) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {/* Fiber sets pointer-events inline; override it on the Canvas itself. */}
      <Canvas
        orthographic
        frameloop="demand"
        dpr={[1, 1.5]}
        style={{ pointerEvents: "none" }}
      >
        <ParticleScene {...props} />
      </Canvas>
    </div>
  );
}
