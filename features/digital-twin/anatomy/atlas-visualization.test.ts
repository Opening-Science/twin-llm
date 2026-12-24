import { describe, expect, test } from "bun:test";
import { Group, Matrix4 } from "three";

import { LiveConditioning } from "../live/live-conditioning";
import { REGULAR_PATTERN } from "../live/heart-cycle";
import { NO_LIVE_VITALS } from "../live/live-rates";
import {
  AtlasVisualizationEffect,
  resolveAtlasVisualization,
  VesselGlucose,
  vesselPlacement,
  type AtlasVisualization,
} from "./atlas-visualization";

const HR = {
  kind: "hr",
  model: {
    enabled: true,
    vitals: NO_LIVE_VITALS,
    heartBpm: 70,
    chambers: { on: false, pattern: REGULAR_PATTERN },
    onStatus: () => undefined,
  },
} satisfies AtlasVisualization;

const GLUCOSE = {
  kind: "glucose",
  model: {
    density: 0.5,
    retry: 0,
    status: "idle",
    onStatus: () => undefined,
  },
} satisfies AtlasVisualization;

const CONTEXT = { atlasId: "bodyparts3d", fitted: false, moving: false } as const;

describe("atlas visualization", () => {
  test("no selection restores the default anatomy presentation", () => {
    expect(resolveAtlasVisualization(null, CONTEXT)).toBeNull();
  });

  test("HR remains available across atlas, fit and pose changes", () => {
    for (const atlasId of ["bodyparts3d", "hra-f", "hra-m"] as const) {
      for (const fitted of [false, true]) {
        for (const moving of [false, true]) {
          expect(resolveAtlasVisualization(HR, { atlasId, fitted, moving })).toEqual({
            effect: HR,
            focus: "heart",
          });
        }
      }
    }
  });

  test("glucose focus and renderer are enabled only on the original standing atlas", () => {
    expect(resolveAtlasVisualization(GLUCOSE, CONTEXT)).toEqual({
      effect: GLUCOSE,
      focus: "heart",
    });
    for (const context of [
      { ...CONTEXT, fitted: true },
      { ...CONTEXT, moving: true },
      { ...CONTEXT, atlasId: "hra-f" as const },
      { ...CONTEXT, atlasId: "hra-m" as const },
    ]) {
      expect(resolveAtlasVisualization(GLUCOSE, context)).toBeNull();
    }
  });

  test("dispatches HR with its original readings, animation rate and status callback", () => {
    const root = new Group();
    const context = {
      atlasId: "bodyparts3d",
      atlas: { root, parts: [] },
      reducedMotion: false,
      vesselsVisible: () => true,
    } satisfies Omit<Parameters<typeof AtlasVisualizationEffect>[0], "visualization">;
    const effect = AtlasVisualizationEffect({
      ...context,
      visualization: HR,
    });
    expect(effect.type).toBe(LiveConditioning);
    expect(effect.props).toMatchObject({
      ...HR.model,
      scheme: "bodyparts3d",
      root,
      parts: context.atlas.parts,
    });
  });

  test("dispatches particles with their model, reduced motion and visibility inputs", () => {
    const vesselsVisible = () => false;
    const effect = AtlasVisualizationEffect({
      visualization: GLUCOSE,
      atlasId: "bodyparts3d",
      atlas: { root: new Group(), parts: [] },
      reducedMotion: true,
      vesselsVisible,
    });
    expect(effect.type).toBe(VesselGlucose);
    expect(effect.props).toMatchObject({
      model: GLUCOSE.model,
      needsFrame: false,
      reducedMotion: true,
      vesselsVisible,
    });
  });

  test("glucose shows on HRA only while BodyParts3D's vessels are drawn on it", () => {
    for (const atlasId of ["hra-f", "hra-m"] as const) {
      expect(
        resolveAtlasVisualization(GLUCOSE, { ...CONTEXT, atlasId, vessels: true }),
      ).toEqual({ effect: GLUCOSE, focus: "heart" });
      expect(
        resolveAtlasVisualization(GLUCOSE, { ...CONTEXT, atlasId, vessels: false }),
      ).toBeNull();
    }
  });

  test("the particles sit in the vessels' frame, after the atlas root's own matrix", () => {
    const root = new Group();
    expect(vesselPlacement(root)).toBeNull();
    root.position.set(0, 1, 0);
    root.userData.vesselFrame = new Matrix4().makeScale(2, 2, 2);
    const placement = vesselPlacement(root);
    if (!placement) throw new Error("No placement");
    expect(placement.elements).toEqual(
      new Matrix4().makeTranslation(0, 1, 0).multiply(new Matrix4().makeScale(2, 2, 2))
        .elements,
    );
  });
});
