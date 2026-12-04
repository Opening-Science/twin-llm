import { NextResponse } from "next/server";

import { LOCKED_MESSAGE } from "@/infrastructure/vault-gate";
import { lockedSkipEvent } from "@/infrastructure/vault-audit";
import type { AppendInput } from "@/packages/audit/append";
import { readUploadAuth, secretsEqual } from "@/packages/vitronic/auth";
import {
  declaresOverProxyLimit,
  reachedProxyLimit,
} from "@/infrastructure/proxy-body-limit";
import {
  CLOUD_CONNECT_SHAPE_PENDING,
  parseCloudConnectExport,
} from "@/packages/vitronic/push";

import { UPLOAD_TOO_LARGE } from "./upload-limit";

/**
 * Vitronic cloud-connect upload POST, as a factory, so the Next route file can
 * export only POST and tests can pass fakes without replacing modules for the
 * whole bun process.
 *
 * The scanner calls this with no browser and no unlock cookie. The upload
 * secret is sealed with the owner's vault key (#341), so while their vault is
 * locked it is not opened: the upload is refused with 423 and a
 * `vault.locked.skip.bodyloop-upload` row says why, as a scheduled task skips
 * (#54), at most once per connection per 10 minutes. An unknown connection id
 * gets 401 and no row. Checking the vault does not count as use.
 */
type UploadRouteContext = {
  readonly params: Promise<unknown>;
};

export type VitronicUploadDeps = {
  readonly vitronicEnv: () => unknown;
  readonly findConnectionForUpload: (
    connectionId: string,
  ) => Promise<UploadConnection | null>;
  /** True when the owner's vault is open now; must not count as use. */
  readonly vaultOpen: (actorId: string) => boolean;
  /** The upload secret, opened with the owner's keys; throws while locked. */
  readonly openUploadSecret: (connection: UploadConnection) => Promise<string>;
  readonly appendAudit: (input: AppendInput) => Promise<unknown>;
  /** True when a locked-skip row may be written for this connection now (`skip-throttle.ts`). */
  readonly mayAuditSkip: (connectionId: string) => boolean;
  /** Receives the error name only, never the error object. */
  readonly logError: (message: string, errorName: string) => void;
};

export type UploadConnection = Readonly<{
  id: string;
  userId: string;
  /** The owner's `User.clerkId`. */
  actorId: string;
  uploadSecretEnc: string;
}>;

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : "unknown";

export const createVitronicUploadHandler = (deps: VitronicUploadDeps) => {
  return async (request: Request, context: UploadRouteContext) => {
    if (!deps.vitronicEnv()) {
      return NextResponse.json({ error: "BodyLoop is not configured." }, { status: 503 });
    }

    if (declaresOverProxyLimit(request.headers.get("content-length"))) {
      return NextResponse.json({ error: UPLOAD_TOO_LARGE }, { status: 413 });
    }

    // A body that reached the proxy's buffer may have been cut, so it is refused
    // as too large rather than failing to parse as Unauthorized.
    const buf = Buffer.from(await request.arrayBuffer());
    if (reachedProxyLimit(buf.byteLength)) {
      return NextResponse.json({ error: UPLOAD_TOO_LARGE }, { status: 413 });
    }

    let body: unknown = null;
    try {
      body = JSON.parse(buf.toString("utf8")) as unknown;
    } catch {
      body = null;
    }

    const auth = readUploadAuth(body);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const { connectionId } = (await context.params) as { connectionId: string };
    if (!connectionId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const connection = await deps.findConnectionForUpload(connectionId);
    if (!connection) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const skipLocked = async () => {
      if (!deps.mayAuditSkip(connection.id)) {
        return NextResponse.json({ error: LOCKED_MESSAGE }, { status: 423 });
      }
      await deps
        .appendAudit(lockedSkipEvent(connection.actorId, "bodyloop-upload"))
        .catch((error: unknown) => {
          deps.logError("[vitronic] locked skip not audited", errorName(error));
        });
      return NextResponse.json({ error: LOCKED_MESSAGE }, { status: 423 });
    };
    if (!deps.vaultOpen(connection.actorId)) return skipLocked();

    // The vault may lock between the check and the read.
    const expected = await deps.openUploadSecret(connection).catch(() => null);
    if (expected === null) return skipLocked();
    if (!secretsEqual(auth[1], expected)) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    try {
      parseCloudConnectExport(body);
    } catch (error) {
      if (error instanceof Error && error.message === CLOUD_CONNECT_SHAPE_PENDING) {
        return NextResponse.json({ error: CLOUD_CONNECT_SHAPE_PENDING }, { status: 501 });
      }
      throw error;
    }

    return NextResponse.json({ ok: true });
  };
};
