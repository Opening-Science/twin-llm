import { NextResponse } from "next/server";

import { DEMO_BODY_IDS, type DemoBodyId } from "@/packages/anatomy/demo-bodies";
import { FITTED_ATLAS_IDS, type FittedAtlasId } from "@/packages/anatomy/fitted-atlases";
import { ATLAS_IDS, type AtlasId } from "@/packages/anatomy/manifest";
import { SKELETON_FRAMES, type SkeletonFrame } from "@/packages/anatomy/skeletons";

/**
 * GET /api/anatomy/status: which atlases are installed, so the UI can say so up
 * front, which demo bodies have a baked rigged variant (the one that walks),
 * and which Blender-fitted atlases are made here, with whether "Fit atlas to
 * body" starts on, and which placed copies of the s0859 skeleton are made here.
 */
export type AnatomyStatusDeps = Readonly<{
  statAtlas: (id: AtlasId) => Promise<boolean>;
  statRiggedBody?: (id: DemoBodyId) => Promise<boolean>;
  statFittedAtlas?: (id: FittedAtlasId) => Promise<boolean>;
  statSkeleton?: (frame: SkeletonFrame) => Promise<boolean>;
  /** The pinned s0859 build, for the CT reference view. */
  statCtReference?: () => Promise<boolean>;
  /** ANATOMY_FITTED_ATLAS; off when absent. */
  fittedAtlasOn?: () => boolean;
}>;

export type AnatomyStatus = Readonly<{
  atlases: readonly Readonly<{ id: AtlasId; installed: boolean }>[];
  riggedBodies: readonly Readonly<{ id: DemoBodyId; installed: boolean }>[];
  fittedAtlases: readonly Readonly<{ id: FittedAtlasId; installed: boolean }>[];
  fittedAtlasOn: boolean;
  skeletons: readonly Readonly<{ id: SkeletonFrame; installed: boolean }>[];
  /** The female demo's CT reference view can load (the pinned s0859 build is here). */
  ctReference: boolean;
}>;

const none = async (): Promise<boolean> => false;

export const createAnatomyStatusHandler = (deps: AnatomyStatusDeps) => {
  return async () => {
    const statRigged = deps.statRiggedBody ?? none;
    const statFitted = deps.statFittedAtlas ?? none;
    const statSkeleton = deps.statSkeleton ?? none;
    const statCt = deps.statCtReference ?? none;
    const [atlases, riggedBodies, fittedAtlases, skeletons, ctReference] =
      await Promise.all([
        Promise.all(
          ATLAS_IDS.map(async (id) => ({ id, installed: await deps.statAtlas(id) })),
        ),
        Promise.all(
          DEMO_BODY_IDS.map(async (id) => ({ id, installed: await statRigged(id) })),
        ),
        Promise.all(
          FITTED_ATLAS_IDS.map(async (id) => ({ id, installed: await statFitted(id) })),
        ),
        Promise.all(
          SKELETON_FRAMES.map(async (id) => ({ id, installed: await statSkeleton(id) })),
        ),
        statCt(),
      ]);
    const body: AnatomyStatus = {
      atlases,
      riggedBodies,
      fittedAtlases,
      fittedAtlasOn: deps.fittedAtlasOn?.() ?? false,
      skeletons,
      ctReference,
    };
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  };
};
