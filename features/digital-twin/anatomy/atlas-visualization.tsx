"use client";

import { useMemo, type ComponentProps } from "react";
import { Matrix4 } from "three";

import { type AtlasId, ATLASES } from "@/packages/anatomy/manifest";

import { LiveConditioning } from "../live/live-conditioning";
import { glucoseUnavailable } from "./glucose-flow";
import { GlucoseParticles, type GlucoseParticlesModel } from "./glucose-particles";
import { type PreparedAtlas } from "./prepare-atlas";
import { vesselFrameOf, vesselWarpOf } from "./standalone-vasculature";

type HeartRateModel = Pick<
  ComponentProps<typeof LiveConditioning>,
  "enabled" | "vitals" | "heartBpm" | "chambers" | "onStatus"
>;

export type AtlasVisualization =
  | Readonly<{ kind: "hr"; model: HeartRateModel }>
  | Readonly<{ kind: "glucose"; model: GlucoseParticlesModel }>;

export const resolveAtlasVisualization = (
  visualization: AtlasVisualization | null,
  context: Readonly<{
    atlasId: AtlasId;
    fitted: boolean;
    moving: boolean;
    /** BodyParts3D's vessels are drawn on this atlas, fitted to it. */
    vessels?: boolean;
  }>,
): Readonly<{
  effect: AtlasVisualization;
  focus: "heart" | null;
}> | null => {
  if (visualization === null) return null;
  switch (visualization.kind) {
    case "hr":
      return { effect: visualization, focus: "heart" };
    case "glucose":
      return glucoseUnavailable(
        context.atlasId,
        context.fitted,
        context.moving,
        context.vessels,
      ) === null
        ? { effect: visualization, focus: "heart" }
        : null;
  }
};

/** Rendered inside the atlas placement group so effects share its coordinates. */
export const AtlasVisualizationEffect = ({
  visualization,
  atlasId,
  atlas,
  reducedMotion,
  vesselsVisible,
}: Readonly<{
  visualization: AtlasVisualization;
  atlasId: AtlasId;
  atlas: Pick<PreparedAtlas, "parts" | "root">;
  reducedMotion: boolean;
  vesselsVisible: () => boolean;
}>) => {
  switch (visualization.kind) {
    case "hr":
      return (
        <LiveConditioning
          {...visualization.model}
          scheme={ATLASES[atlasId].scheme}
          parts={atlas.parts}
          root={atlas.root}
        />
      );
    case "glucose":
      return (
        <VesselGlucose
          model={visualization.model}
          root={atlas.root}
          needsFrame={atlasId !== "bodyparts3d"}
          reducedMotion={reducedMotion}
          vesselsVisible={vesselsVisible}
        />
      );
  }
};

/** Where BodyParts3D's vessels sit beside the atlas root: its matrix, then their frame. */
export const vesselPlacement = (root: PreparedAtlas["root"]): Matrix4 | null => {
  const frame = vesselFrameOf(root);
  if (!frame) return null;
  root.updateMatrix();
  return new Matrix4().multiplyMatrices(root.matrix, frame);
};

/**
 * The particles are authored on BodyParts3D's vessels. On another atlas they
 * follow those vessels where `replaceStandaloneVasculature` put them: in the
 * vessels' frame, then bent with the fit, as in Your Day.
 */
export const VesselGlucose = ({
  model,
  root,
  needsFrame,
  reducedMotion,
  vesselsVisible,
}: Readonly<{
  model: GlucoseParticlesModel;
  root: PreparedAtlas["root"];
  /** Not BodyParts3D: without its vessels' frame the particles have no place. */
  needsFrame: boolean;
  reducedMotion: boolean;
  vesselsVisible: () => boolean;
}>) => {
  const placement = useMemo(() => vesselPlacement(root), [root]);
  const particles = (
    <GlucoseParticles
      model={model}
      reducedMotion={reducedMotion}
      vesselsVisible={vesselsVisible}
      warp={placement ? vesselWarpOf(root) : null}
    />
  );
  if (!placement) return needsFrame ? null : particles;
  return (
    <group matrixAutoUpdate={false} matrix={placement}>
      {particles}
    </group>
  );
};
