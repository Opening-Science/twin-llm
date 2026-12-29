import {
  BRAINS,
  brainVersion,
  isBrainAtlasId,
  type BrainAtlasId,
} from "@/packages/anatomy/brain";

import { BRAIN_NOT_INSTALLED_API } from "./anatomy-copy";
import { createPinnedGlbHandler } from "./pinned-glb-handler";

/**
 * GET /api/anatomy/brain/:atlasId. The named brain regions for an HRA atlas,
 * served by the atlas route's caching and 404 rules. Unknown ids are 404 and
 * never reach the disk.
 */
export const createBrainHandler = (
  deps: Readonly<{
    openBrain: (id: BrainAtlasId) => Promise<Uint8Array<ArrayBuffer> | null>;
  }>,
) =>
  createPinnedGlbHandler<BrainAtlasId>({
    param: "atlasId",
    isId: isBrainAtlasId,
    sha256: (id) => BRAINS[id].sha256,
    version: brainVersion,
    open: deps.openBrain,
    notInstalled: BRAIN_NOT_INSTALLED_API,
  });
