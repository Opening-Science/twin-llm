import { createAnatomyStatusHandler } from "@/features/digital-twin/anatomy/status-handler";
import { anatomyEnv } from "@/infrastructure/env";
import {
  statAtlas,
  statCtReference,
  statFittedAtlas,
  statRiggedBody,
  statSkeleton,
} from "@/packages/anatomy/atlas-store";

export const GET = createAnatomyStatusHandler({
  statAtlas,
  statRiggedBody,
  statFittedAtlas,
  statSkeleton,
  statCtReference,
  fittedAtlasOn: () => anatomyEnv().fittedAtlasOn,
});
