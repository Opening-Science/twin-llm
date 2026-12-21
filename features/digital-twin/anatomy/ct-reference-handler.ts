import { NextResponse } from "next/server";

import { S0859_PIN } from "@/packages/anatomy/skeletons";

import { CT_REFERENCE_NOT_INSTALLED_API } from "./anatomy-copy";

/**
 * GET /api/anatomy/reference: the pinned s0859 build as it is, in its own CT
 * frame, for the female demo's CT reference view. A public CC BY file, like
 * the atlases: no auth, no audit. Its bytes are pinned, so a versioned URL
 * (`?v=` the pin) is cached for good.
 */
export type CtReferenceDeps = Readonly<{
  openCtReference: () => Promise<Uint8Array<ArrayBuffer> | null>;
  /** Cheap check (cached by size and time) that the pinned build is here. */
  statCtReference: () => Promise<boolean>;
}>;

const ETAG = `"${S0859_PIN.sha256}"`;
const CACHE = "public, max-age=31536000, immutable";

const notInstalled = () =>
  NextResponse.json(
    { error: CT_REFERENCE_NOT_INSTALLED_API, installed: false },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );

export const createCtReferenceHandler = (deps: CtReferenceDeps) => {
  return async (request: Request) => {
    // A browser that already holds the pin needs no bytes: confirm the build
    // is still here without reading the whole file.
    if (request.headers.get("if-none-match")?.includes(S0859_PIN.sha256)) {
      if (!(await deps.statCtReference())) return notInstalled();
      return new Response(null, {
        status: 304,
        headers: { ETag: ETAG, "Cache-Control": CACHE },
      });
    }
    const bytes = await deps.openCtReference();
    if (!bytes) return notInstalled();
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": "model/gltf-binary",
        "Content-Length": String(bytes.byteLength),
        ETag: ETAG,
        "Cache-Control": CACHE,
      },
    });
  };
};
