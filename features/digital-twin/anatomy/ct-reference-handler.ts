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
}>;

const ETAG = `"${S0859_PIN.sha256}"`;

export const createCtReferenceHandler = (deps: CtReferenceDeps) => {
  return async (request: Request) => {
    const bytes = await deps.openCtReference();
    if (!bytes) {
      return NextResponse.json(
        { error: CT_REFERENCE_NOT_INSTALLED_API, installed: false },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    const cache = "public, max-age=31536000, immutable";
    if (request.headers.get("if-none-match")?.includes(S0859_PIN.sha256)) {
      return new Response(null, {
        status: 304,
        headers: { ETag: ETAG, "Cache-Control": cache },
      });
    }
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": "model/gltf-binary",
        "Content-Length": String(bytes.byteLength),
        ETag: ETAG,
        "Cache-Control": cache,
      },
    });
  };
};
