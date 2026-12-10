import { NextResponse } from "next/server";

import { type SkeletonStatus } from "@/packages/anatomy/open-skeleton";

import { SKELETON_NOT_CONFIGURED_API, SKELETON_PROBLEM_API } from "./anatomy-copy";
import { servePinnedGlb } from "./pinned-glb-handler";

/**
 * GET /api/anatomy/skeleton: the open-anatomy skeleton GLB named by
 * ANATOMY_SKELETON_GLB. Public CC BY CT data, not personal data, so no auth
 * or audit, like the atlases. It is pinned like them: the ETag is
 * ANATOMY_SKELETON_SHA256, and a file with any other hash is not served.
 *
 * It answers from the same check as GET /api/anatomy/status
 * (`readSkeleton`), so the GLB is served only when the status would show
 * the skeleton, and a 404 names the same `problem` the status reports.
 */
export type SkeletonDeps = Readonly<{
  /** The shared fail-closed check, as the status route reads it. */
  readSkeleton: () => Promise<SkeletonStatus>;
  /** The configured pin; null when no skeleton or no pin is configured. */
  skeletonSha256: () => string | null;
  /** The GLB's bytes only when they hash to the pin; null otherwise. */
  openSkeleton: () => Promise<Uint8Array<ArrayBuffer> | null>;
}>;

const NOT_SERVED = { status: 404, headers: { "Cache-Control": "no-store" } } as const;

export const createSkeletonHandler = (deps: SkeletonDeps) => {
  return async (request: Request) => {
    const status = await deps.readSkeleton();
    if (status.problem !== null) {
      return NextResponse.json(
        {
          error: SKELETON_PROBLEM_API[status.problem],
          problem: status.problem,
          installed: false,
        },
        NOT_SERVED,
      );
    }
    const sha256 = deps.skeletonSha256();
    if (status.skeleton === null || sha256 === null) {
      return NextResponse.json(
        { error: SKELETON_NOT_CONFIGURED_API, installed: false },
        NOT_SERVED,
      );
    }
    // The viewer's URL carries no `?v=` for a local build, so it always revalidates.
    return servePinnedGlb(request, {
      sha256,
      version: null,
      open: deps.openSkeleton,
      // `readSkeleton` checked the file against the pin for this very request,
      // so a removed or replaced file never gets a 304.
      stillPinned: async () => status.skeleton !== null,
      notInstalled: SKELETON_PROBLEM_API.file,
    });
  };
};
