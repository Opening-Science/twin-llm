import { createHash } from "node:crypto";

import { NextResponse } from "next/server";

import { isSkeletonFrame, type SkeletonFrame } from "@/packages/anatomy/skeletons";

import { SKELETON_NOT_INSTALLED_API } from "./anatomy-copy";

/**
 * GET /api/anatomy/skeleton/:frame: a placed copy of the s0859 bones
 * (`hra-f` for HRA female's own frame, `anny-adult-f` for the rigged female
 * body's). Public CC BY files from a closed list, like the atlases: no auth,
 * no audit.
 *
 * Unlike the atlases the copy is made on this machine and has no byte pin
 * (its name carries the build's), so it is never cached as immutable: the
 * ETag is the SHA-256 of the bytes served, and a browser revalidates.
 */
export type SkeletonDeps = Readonly<{
  openSkeleton: (frame: SkeletonFrame) => Promise<Uint8Array<ArrayBuffer> | null>;
}>;

type RouteContext = { params: Promise<unknown> };

const REVALIDATE = "public, max-age=0, must-revalidate";

const matchesEtag = (header: string | null, etag: string): boolean =>
  header !== null &&
  header
    .split(",")
    .map((value) => value.trim().replace(/^W\//, ""))
    .some((value) => value === etag || value === "*");

export const createSkeletonHandler = (deps: SkeletonDeps) => {
  return async (request: Request, context: RouteContext) => {
    const params = (await context.params) as Record<string, unknown>;
    const frame = params.frame;
    if (!isSkeletonFrame(frame)) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    const bytes = await deps.openSkeleton(frame);
    if (!bytes) {
      return NextResponse.json(
        { error: SKELETON_NOT_INSTALLED_API, installed: false },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    const etag = `"${createHash("sha256").update(bytes).digest("hex")}"`;
    if (matchesEtag(request.headers.get("if-none-match"), etag)) {
      return new Response(null, {
        status: 304,
        headers: { ETag: etag, "Cache-Control": REVALIDATE },
      });
    }
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": "model/gltf-binary",
        "Content-Length": String(bytes.byteLength),
        ETag: etag,
        "Cache-Control": REVALIDATE,
        "X-Content-Type-Options": "nosniff",
      },
    });
  };
};
