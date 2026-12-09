"use client";

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { type Group, OrthographicCamera, PerspectiveCamera } from "three";

import { type AtlasScheme } from "@/packages/anatomy/manifest";

import { type StandaloneAtlasEffects } from "../../anatomy/anatomy-layers";
import { REGULAR_PATTERN } from "../../live/heart-cycle";
import { LiveConditioning } from "../../live/live-conditioning";
import { NO_LIVE_VITALS } from "../../live/live-rates";
import { type YourDayParticleView } from "./your-day-particle-view";

const CHAMBERS = { on: true, pattern: REGULAR_PATTERN };
const ignoreStatus = () => undefined;

export function YourDayVitalsEffects({
  atlas,
  playing,
  reducedMotion,
  bpm,
  scheme,
  particleView,
}: StandaloneAtlasEffects &
  Readonly<{
    playing: boolean;
    reducedMotion: boolean;
    bpm: number | null;
    scheme: AtlasScheme;
    particleView: YourDayParticleView;
  }>) {
  const activeBpm = playing && !reducedMotion ? bpm : null;
  const anchor = useRef<Group>(null);
  // Publish the finished body pose after camera, layer, and heart updates.
  useFrame(({ gl, scene, camera }) => {
    gl.render(scene, camera);
    if (
      anchor.current &&
      (camera instanceof OrthographicCamera || camera instanceof PerspectiveCamera)
    ) {
      particleView.publish(
        camera,
        anchor.current,
        atlas.parts.some(
          ({ system, mesh }) => system === "cardiovascular" && mesh.visible,
        ),
      );
    }
  }, 1);
  return (
    <>
      <LiveConditioning
        enabled={activeBpm !== null}
        vitals={NO_LIVE_VITALS}
        heartBpm={activeBpm}
        scheme={scheme}
        parts={atlas.parts}
        root={atlas.root}
        chambers={CHAMBERS}
        onStatus={ignoreStatus}
      />
      <group ref={anchor} />
    </>
  );
}
