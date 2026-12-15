import {
  NERVE_ATLAS_IDS,
  NERVES,
  nervesVersion,
  type NerveAtlasId,
} from "@/packages/anatomy/nerves";

import { NERVES_NOT_INSTALLED_API } from "./anatomy-copy";
import { createPinnedGlbHandler } from "./pinned-glb-handler";

const isNerveAtlasId = (value: unknown): value is NerveAtlasId =>
  typeof value === "string" && (NERVE_ATLAS_IDS as readonly string[]).includes(value);

/**
 * GET /api/anatomy/nerves/:atlasId. The peripheral nerves fitted to an HRA
 * atlas: a CC BY-SA 4.0 file of its own, served by the atlas route's caching
 * and 404 rules. Unknown ids are 404 and never reach the disk.
 */
export const createNervesHandler = (
  deps: Readonly<{
    openNerves: (id: NerveAtlasId) => Promise<Uint8Array<ArrayBuffer> | null>;
  }>,
) =>
  createPinnedGlbHandler<NerveAtlasId>({
    param: "atlasId",
    isId: isNerveAtlasId,
    sha256: (id) => NERVES[id].sha256,
    version: nervesVersion,
    open: deps.openNerves,
    notInstalled: NERVES_NOT_INSTALLED_API,
  });
