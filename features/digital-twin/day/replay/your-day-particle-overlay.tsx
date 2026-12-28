"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useRef, useSyncExternalStore } from "react";
import { type Group } from "three";

import { type GlucoseStatus } from "../../anatomy/glucose-flow";
import { ReplayParticleEffects } from "../../anatomy/replay-particle-effects";
import { type LiveValue, useLiveValue } from "./live-value";
import { type ReplayParticleModel } from "./your-day-particle-model";
import { type YourDayParticleView } from "./your-day-particle-view";

export type ParticleState = Readonly<{
  models: readonly ReplayParticleModel[];
  playing: boolean;
  reducedMotion: boolean;
}>;

type OverlayProps = Readonly<{
  view: YourDayParticleView;
  /** Read inside the canvas, so a seek re-renders the particles, not the Canvas. */
  state: LiveValue<ParticleState>;
  onStatus: (status: GlucoseStatus) => void;
}>;

function ParticleScene({ view, state, onStatus }: OverlayProps) {
  const models = useLiveValue(state, (value) => value.models);
  const playing = useLiveValue(state, (value) => value.playing);
  const reducedMotion = useLiveValue(state, (value) => value.reducedMotion);
  const placement = useRef<Group>(null);
  const warp = useSyncExternalStore(view.subscribe, view.warp, view.warp);
  const organs = useSyncExternalStore(view.subscribe, view.organs, view.organs);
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

  useFrame(({ gl, scene }) => {
    const camera = placement.current && view.apply(placement.current);
    if (camera) gl.render(scene, camera);
  }, 1);

  return (
    <group ref={placement} matrixAutoUpdate={false}>
      <ReplayParticleEffects
        models={models}
        playing={playing}
        reducedMotion={reducedMotion}
        onStatus={onStatus}
        vesselsVisible={view.vesselsVisible}
        warp={warp}
        organs={organs}
      />
    </group>
  );
}

export const YourDayParticleOverlay = memo(function YourDayParticleOverlay(
  props: OverlayProps,
) {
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
});
