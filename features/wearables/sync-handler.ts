import { NextResponse } from "next/server";

import type { RecordDisclosure } from "@/infrastructure/disclosure-ledger";
import type { PersonalRead } from "@/infrastructure/personal-read-audit";

import {
  auditThenSave,
  type PreparedSync,
  type SyncedProvider,
  vendorSyncDisclosure,
} from "./audited-sync";
import { syncWindowProblem } from "./sync-window";

/**
 * Wearable sync POST, as one factory for Oura, Whoop and Google Health. The
 * three routes only differed in copy and Oura's sandbox flag, so each route
 * file wires its provider here and tests pass fakes instead of replacing
 * modules.
 *
 * Each sync writes one `personal.read.sync-<provider>` row with the metric count
 * before its snapshot is stored (`auditThenSave`); when the row cannot be
 * written nothing is stored and the sync reports failed.
 *
 * The request to the vendor is written to the disclosure ledger first (#140);
 * when that write fails nothing is fetched and the sync reports failed. With no
 * account linked nothing can be sent, so nothing is written there either.
 *
 * `logError` gets the error name, never the error: a provider message can
 * carry token or response-body text into the server log.
 */

export type WearableSyncProvider = SyncedProvider;

export type WearableSyncRequest = Readonly<{
  sandbox?: boolean;
  startDate?: string;
  endDate?: string;
}>;

export type WearableSyncDeps = {
  readonly provider: WearableSyncProvider;
  readonly isConfigured: () => boolean;
  readonly resolveActorId: () => Promise<string | null>;
  readonly findAppUserId: (clerkId: string) => Promise<string | null>;
  /** True when this user (or the route's subject) has linked an account. */
  readonly isConnected: (userId: string) => Promise<boolean>;
  readonly sync: (
    userId: string,
    request: WearableSyncRequest,
  ) => Promise<
    PreparedSync<{ readonly metrics: readonly unknown[]; readonly window: unknown }>
  >;
  readonly auditPersonalRead: (read: PersonalRead) => Promise<unknown>;
  readonly recordDisclosure: RecordDisclosure;
  readonly logError: (message: string, errorName: string) => void;
};

type SyncCopy = Readonly<{
  unconfigured: string;
  signIn: string;
  failed: string;
}>;

const COPY: Readonly<Record<WearableSyncProvider, SyncCopy>> = {
  oura: {
    unconfigured: "Oura is not configured.",
    signIn: "Sign in to sync Oura.",
    failed: "Could not sync Oura data. Reconnect and try again.",
  },
  whoop: {
    unconfigured: "WHOOP is not configured.",
    signIn: "Sign in to sync WHOOP.",
    failed: "Could not sync WHOOP data. Reconnect and try again.",
  },
  "google-health": {
    unconfigured: "Google Health is not configured.",
    signIn: "Sign in to sync Google Health.",
    failed:
      "Could not sync Google Health. Confirm Fitbit is linked to the Google account and API access is enabled, then reconnect.",
  },
};

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : "unknown";

/**
 * The body as a sync request, field by field: dates only as text, the
 * sandbox only as `true`, so the sync and the ledger read the same flag.
 * Anything else (null, an array, a number) is no request, so the default
 * window applies.
 */
export const parseSyncRequest = (body: unknown): WearableSyncRequest => {
  const record =
    typeof body === "object" && body !== null && !Array.isArray(body) ? body : {};
  const text = (key: string) => {
    const value: unknown = Reflect.get(record, key);
    return typeof value === "string" ? value : undefined;
  };
  return {
    sandbox: Reflect.get(record, "sandbox") === true ? true : undefined,
    startDate: text("startDate"),
    endDate: text("endDate"),
  };
};

/**
 * The metrics that belong to a day. A window with none is one the vendor had
 * nothing for: Oura's age, for one, comes back for any window, so the plain
 * count never reaches zero. The full-history walk (#1053) stops there.
 */
export const datedMetricCount = (metrics: readonly unknown[]): number =>
  metrics.filter((metric) => {
    if (typeof metric !== "object" || metric === null) return false;
    const date: unknown = Reflect.get(metric, "date");
    return typeof date === "string" && date !== "";
  }).length;

export const createWearableSyncHandler = (deps: WearableSyncDeps) => {
  const copy = COPY[deps.provider];

  return async (request: Request) => {
    if (!deps.isConfigured()) {
      return NextResponse.json({ error: copy.unconfigured }, { status: 503 });
    }

    const clerkId = await deps.resolveActorId();
    if (!clerkId) {
      return NextResponse.json({ error: copy.signIn }, { status: 401 });
    }

    const appUserId = await deps.findAppUserId(clerkId);
    if (!appUserId) {
      return NextResponse.json({ error: "User record missing." }, { status: 400 });
    }

    const body: unknown = await request.json().catch(() => ({}));
    const { sandbox, startDate, endDate } = parseSyncRequest(body);
    // Checked before anything is audited or fetched, so a range the sync
    // cannot cover is refused with the reason, never synced as another (#1101).
    const problem = syncWindowProblem({ startDate, endDate });
    if (problem !== null) return NextResponse.json({ error: problem }, { status: 400 });

    try {
      if (!(await deps.isConnected(appUserId))) {
        return NextResponse.json({ error: copy.failed }, { status: 502 });
      }
      const summary = await auditThenSave(
        () => deps.sync(appUserId, { sandbox, startDate, endDate }),
        deps.provider,
        clerkId,
        deps.auditPersonalRead,
        () =>
          deps.recordDisclosure(
            vendorSyncDisclosure(deps.provider, clerkId, { sandbox: sandbox === true }),
          ),
      );
      return NextResponse.json({
        ok: true,
        metricCount: summary.metrics.length,
        datedMetricCount: datedMetricCount(summary.metrics),
        window: summary.window,
      });
    } catch (error) {
      deps.logError(`[${deps.provider}] sync failed`, errorName(error));
      return NextResponse.json({ error: copy.failed }, { status: 502 });
    }
  };
};
