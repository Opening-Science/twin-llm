"use client";

import { useFrame } from "@react-three/fiber";
import { useLayoutEffect, useMemo, useRef } from "react";
import { type Group, Matrix4, OrthographicCamera, PerspectiveCamera } from "three";

import { type AtlasScheme } from "@/packages/anatomy/manifest";

import { type StandaloneAtlasEffects } from "../../anatomy/anatomy-layers";
import { atlasOriginOrgans } from "../../anatomy/origin-organs";
import { vesselFrameOf, vesselWarpOf } from "../../anatomy/standalone-vasculature";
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
  needsVesselFrame,
  onVesselsPlaced,
}: StandaloneAtlasEffects &
  Readonly<{
    playing: boolean;
    reducedMotion: boolean;
    bpm: number | null;
    scheme: AtlasScheme;
    particleView: YourDayParticleView;
    /** The atlas is not BodyParts3D, so the particles need its vessels' frame. */
    needsVesselFrame: boolean;
    /** Whether the particles have a place on this atlas; false hides them. */
    onVesselsPlaced: (placed: boolean) => void;
  }>) {
  const activeBpm = playing && !reducedMotion ? bpm : null;
  const anchor = useRef<Group>(null);
  // The particles are authored on BodyParts3D. On HRA they follow BodyParts3D's
  // vessels where `replaceStandaloneVasculature` put them, so one body serves
  // both organ picking and replay. HRA without those vessels has no place for
  // them: null, and nothing is published, so they stay hidden.
  const placement = useMemo(() => {
    atlas.root.updateMatrix();
    const frame = vesselFrameOf(atlas.root);
    if (frame) return new Matrix4().multiplyMatrices(atlas.root.matrix, frame);
    return needsVesselFrame ? null : atlas.root.matrix.clone();
  }, [atlas, needsVesselFrame]);
  useLayoutEffect(
    () => onVesselsPlaced(placement !== null),
    [onVesselsPlaced, placement],
  );
  // Fitted vessels bend past that frame; each particle follows them there.
  useLayoutEffect(() => {
    particleView.setWarp(vesselWarpOf(atlas.root));
    return () => particleView.setWarp(null);
  }, [atlas, particleView]);
  // The glow lights the origin organ of the atlas on screen (HRA female's on
  // a female body), in the particles' frame; BodyParts3D has none, so null.
  useLayoutEffect(() => {
    if (!placement) return;
    atlas.root.updateMatrix();
    const rootToParticles = placement.clone().invert().multiply(atlas.root.matrix);
    const organs = atlasOriginOrgans(atlas.root, atlas.parts, rootToParticles);
    particleView.setOrgans(organs);
    return () => {
      particleView.setOrgans(null);
      for (const shapes of organs?.values() ?? [])
        for (const shape of shapes) shape.dispose();
    };
  }, [atlas, placement, particleView]);
  // Publish the finished body pose after camera, layer, and heart updates.
  useFrame(({ gl, scene, camera }) => {
    gl.render(scene, camera);
    if (
      placement &&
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
      {placement && <group ref={anchor} matrix={placement} matrixAutoUpdate={false} />}
    </>
  );
}
