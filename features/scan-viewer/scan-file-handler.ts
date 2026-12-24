import { NextResponse } from "next/server";

import { SCAN_FILE_MISMATCH, SCAN_FILE_NOT_FOUND } from "./scan-viewer-copy";
import type { ScanFile } from "./scan-store";

/**
 * GET /api/scans/<id>/<file>: one file of a prepared open-data scan, only when
 * the manifest lists it and its SHA-256 matches. Open data (CC BY 4.0), nothing
 * personal: no audit. The ETag is the file's SHA-256, so a browser that already
 * holds it gets a 304 once the file has been checked again.
 */
export type ScanFileDeps = Readonly<{
  readScanFile: (id: string, path: string) => Promise<ScanFile>;
}>;

const TYPES: Readonly<Record<string, string>> = {
  webp: "image/webp",
  json: "application/json; charset=utf-8",
};

const contentType = (path: string): string =>
  TYPES[path.slice(path.lastIndexOf(".") + 1)] ?? "application/octet-stream";

export const createScanFileHandler = (deps: ScanFileDeps) => {
  return async (
    request: Request,
    context: { params: Promise<{ id: string; file: string[] }> },
  ): Promise<Response> => {
    const { id, file } = await context.params;
    const path = file.join("/");
    const result = await deps.readScanFile(id, path);
    if (result.state === "not-found") {
      return NextResponse.json(
        { error: SCAN_FILE_NOT_FOUND },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (result.state === "mismatch") {
      return NextResponse.json(
        { error: SCAN_FILE_MISMATCH },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }
    const etag = `"${result.sha256}"`;
    const headers = {
      ETag: etag,
      "Cache-Control": "private, no-cache",
      "X-Content-Type-Options": "nosniff",
    };
    if (request.headers.get("if-none-match")?.includes(result.sha256)) {
      return new Response(null, { status: 304, headers });
    }
    return new Response(result.bytes, {
      status: 200,
      headers: {
        ...headers,
        "Content-Type": contentType(path),
        "Content-Length": String(result.bytes.byteLength),
      },
    });
  };
};
