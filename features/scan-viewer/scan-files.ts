"use client";

import { OUTLINES_FILE, outlinesSchema, type ScanOutlines } from "./manifest";
import {
  OUTLINES_MISMATCH,
  OUTLINES_MISSING,
  SCAN_FILES_OFF,
  SLICE_MISMATCH,
  SLICE_MISSING,
} from "./scan-viewer-copy";

/** How the scan's files are asked for, and what is said when one does not come. */

export type Load = "loading" | "ok" | "mismatch" | "missing" | "off";

export const fileUrl = (id: string, path: string): string =>
  `/api/scans/${encodeURIComponent(id)}/${path.split("/").map(encodeURIComponent).join("/")}`;

/**
 * 409 means the server refused a file whose SHA-256 did not match the manifest,
 * 403 that CT scans were switched off after this page was opened.
 */
export const loadOf = ({ status, ok }: Pick<Response, "status" | "ok">): Load =>
  status === 409 ? "mismatch" : status === 403 ? "off" : ok ? "ok" : "missing";

/** Why the slice is not shown; null while there is nothing to say. */
export const sliceNote = (load: Load): string | null => {
  if (load === "off") return SCAN_FILES_OFF;
  if (load === "mismatch") return SLICE_MISMATCH;
  return load === "missing" ? SLICE_MISSING : null;
};

/** Why a file that did not load is missing, asked again past the cache. */
export const failureOf = async (url: string): Promise<Load> => {
  try {
    return loadOf(await fetch(url, { method: "GET", cache: "no-store" }));
  } catch {
    return "missing";
  }
};

/** The same for the outlines. */
export const outlinesNote = (load: Load): string | null => {
  if (load === "off") return SCAN_FILES_OFF;
  if (load === "mismatch") return OUTLINES_MISMATCH;
  return load === "missing" ? OUTLINES_MISSING : null;
};

/** A scan's outlines, or why there are none to draw. */
export const readOutlines = async (
  id: string,
): Promise<Readonly<{ load: Load; outlines: ScanOutlines | null }>> => {
  try {
    const response = await fetch(fileUrl(id, OUTLINES_FILE));
    const load = loadOf(response);
    if (load !== "ok") return { load, outlines: null };
    const parsed = outlinesSchema.safeParse(await response.json());
    return parsed.success
      ? { load, outlines: parsed.data }
      : { load: "missing", outlines: null };
  } catch {
    return { load: "missing", outlines: null };
  }
};
