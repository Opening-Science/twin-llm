"use client";

import { useCallback } from "react";

import { type StandaloneAtlasEffects } from "../../anatomy/anatomy-layers";
import { type GlucoseStatus } from "../../anatomy/glucose-flow";
import { ReplayParticleEffects } from "../../anatomy/replay-particle-effects";
import { REGULAR_PATTERN } from "../../live/heart-cycle";
import { LiveConditioning } from "../../live/live-conditioning";
import { NO_LIVE_VITALS } from "../../live/live-rates";
import { type ReplayParticleModel } from "./your-day-particle-model";

const CHAMBERS = { on: true, pattern: REGULAR_PATTERN };
const ignoreStatus = () => undefined;

export function YourDayVitalsEffects({
  atlas,
  playing,
  reducedMotion,
  bpm,
  particles,
  particleRetry,
  onParticleStatus,
}: StandaloneAtlasEffects &
  Readonly<{
    playing: boolean;
    reducedMotion: boolean;
    bpm: number | null;
    particles: readonly ReplayParticleModel[];
    particleRetry: number;
    onParticleStatus: (status: GlucoseStatus) => void;
  }>) {
  const activeBpm = playing && !reducedMotion ? bpm : null;
  const vesselsVisible = useCallback(
    () =>
      atlas.parts.some(({ system, mesh }) => system === "cardiovascular" && mesh.visible),
    [atlas],
  );
  return (
    <>
      <LiveConditioning
        enabled={activeBpm !== null}
        vitals={NO_LIVE_VITALS}
        heartBpm={activeBpm}
        scheme="bodyparts3d"
        parts={atlas.parts}
        root={atlas.root}
        chambers={CHAMBERS}
        onStatus={ignoreStatus}
      />
      {particles.length > 0 && (
        <ReplayParticleEffects
          key={particleRetry}
          models={particles}
          onStatus={onParticleStatus}
          playing={playing}
          reducedMotion={reducedMotion}
          vesselsVisible={vesselsVisible}
        />
      )}
    </>
  );
}
