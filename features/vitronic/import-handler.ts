import { NextResponse } from "next/server";

import {
  declaresOverProxyLimit,
  reachedProxyLimit,
} from "@/infrastructure/proxy-body-limit";
import {
  exportMeasurementsSchema,
  exportScanSchema,
  isGlb,
  measurementSetsOf,
} from "@/packages/vitronic/bodyloop-export";
import { GlbTooLargeError } from "@/packages/vitronic/glb";
import type { VitronicMeasurementSets } from "@/packages/vitronic/measurement-sets";
import { VitronicScanKeyConflictError } from "@/packages/vitronic/sync-errors";
import type { VitronicViatar } from "@/packages/vitronic/viatars";

import { UPLOAD_TOO_LARGE } from "./upload-limit";

/**
 * POST /api/vitronic/subjects/[subjectId]/import: one scan of a BodyLoop file
 * export, sent by the owner's own browser while their vault is open (the route
 * wraps this in `withUnlocked`). Multipart, so a mesh near the request limit
 * fits, which it would not as base64 JSON: `scan` (the scan's ids and time),
 * `measurements` (its measurement sets) and `glb` (the mesh). The browser reads
 * these from the export and never sends the person's record in it
 * (`bodyloop-export.ts`); fields other than these are refused, not ignored.
 */
type ImportRouteContext = { readonly params: Promise<{ subjectId: string }> };

type ImportResult = Readonly<{
  glbSha256: string | null;
  viatarId: number;
}>;

export type VitronicImportDeps = {
  readonly vitronicEnv: () => unknown;
  readonly resolveActorId: () => Promise<string | null>;
  readonly findAppUserId: (clerkId: string) => Promise<string | null>;
  readonly requireSubjectForUser: (userId: string, subjectId: string) => Promise<unknown>;
  readonly importScannerExport: (params: {
    readonly userId: string;
    readonly actor: string;
    readonly subjectId: string;
    readonly viatar: VitronicViatar;
    readonly sets: VitronicMeasurementSets;
    readonly glb: Uint8Array;
  }) => Promise<ImportResult>;
  /** Receives the error name only, never the error object. */
  readonly logError: (message: string, errorName: string) => void;
};

const FIELDS = new Set(["scan", "measurements", "glb"]);

const json = (text: unknown): unknown => {
  if (typeof text !== "string") return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export const IMPORT_COPY = {
  notConfigured: "BodyLoop is not configured.",
  signIn: "Sign in to import a BodyLoop export.",
  userMissing: "User record missing.",
  notFound: "Not found.",
  incomplete: "This BodyLoop export is incomplete or not a scan export.",
  notGlb: "The mesh is not a GLB file.",
  meshTooLarge: "BodyLoop mesh is too large.",
  otherPerson: "This export is for another person's scans.",
  failed: "Could not store the BodyLoop export.",
} as const;

/**
 * The request's form. Read here so the raw body (as large as the mesh) is
 * unreachable once parsed, and only the form's copy is held after this.
 */
const readForm = async (request: Request): Promise<FormData | "too-large" | null> => {
  const body = await request.arrayBuffer().catch(() => null);
  if (!body) return null;
  // A body that reached the proxy's buffer may have been cut.
  if (reachedProxyLimit(body.byteLength)) return "too-large";
  try {
    return await new Response(body, {
      headers: { "content-type": request.headers.get("content-type") ?? "" },
    }).formData();
  } catch {
    return null;
  }
};

export const createVitronicImportHandler = (deps: VitronicImportDeps) => {
  return async (request: Request, context: ImportRouteContext) => {
    if (!deps.vitronicEnv()) return fail(IMPORT_COPY.notConfigured, 503);
    const clerkId = await deps.resolveActorId();
    if (!clerkId) return fail(IMPORT_COPY.signIn, 401);
    const appUserId = await deps.findAppUserId(clerkId);
    if (!appUserId) return fail(IMPORT_COPY.userMissing, 400);

    const { subjectId } = await context.params;
    try {
      await deps.requireSubjectForUser(appUserId, subjectId);
    } catch {
      return fail(IMPORT_COPY.notFound, 404);
    }

    if (declaresOverProxyLimit(request.headers.get("content-length"))) {
      return fail(UPLOAD_TOO_LARGE, 413);
    }
    const form = await readForm(request);
    if (form === "too-large") return fail(UPLOAD_TOO_LARGE, 413);
    if (!form) return fail(IMPORT_COPY.incomplete, 400);
    if ([...form.keys()].some((key) => !FIELDS.has(key))) {
      return fail(IMPORT_COPY.incomplete, 400);
    }
    const scan = exportScanSchema.safeParse(json(form.get("scan")));
    const measurements = exportMeasurementsSchema.safeParse(
      json(form.get("measurements")),
    );
    const file = form.get("glb");
    if (!scan.success || !measurements.success || !(file instanceof Blob)) {
      return fail(IMPORT_COPY.incomplete, 400);
    }
    const glb = new Uint8Array(await file.arrayBuffer());
    if (!isGlb(glb)) return fail(IMPORT_COPY.notGlb, 400);

    try {
      const result = await deps.importScannerExport({
        userId: appUserId,
        actor: clerkId,
        subjectId,
        viatar: {
          viatar_id: scan.data.viatar_id,
          proband_id: scan.data.proband_id,
          meta: scan.data.crtime ? { crtime: scan.data.crtime } : null,
        },
        sets: measurementSetsOf(measurements.data),
        glb,
      });
      return NextResponse.json({
        ok: true,
        viatarId: result.viatarId,
        glbSha256: result.glbSha256,
      });
    } catch (error) {
      if (error instanceof VitronicScanKeyConflictError) {
        return fail(IMPORT_COPY.otherPerson, 409);
      }
      if (error instanceof GlbTooLargeError) return fail(IMPORT_COPY.meshTooLarge, 413);
      deps.logError(
        "[vitronic] export import failed",
        error instanceof Error ? error.name : "unknown",
      );
      return fail(IMPORT_COPY.failed, 502);
    }
  };
};
