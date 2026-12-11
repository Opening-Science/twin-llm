import { NextResponse } from "next/server";

import type { PersonalRead } from "@/infrastructure/personal-read-audit";

import type { WhoopSummary } from "./summary";

/**
 * Whoop routes for a scan subject who is not Self, as factories so tests pass
 * fakes. Every read and write is scoped to the owner's own subject; a subject
 * that is not theirs, or is Self, answers 404 (`whoop-subject-not-found`).
 * The sync goes through `createWearableSyncHandler` in its route file.
 */

export type SubjectWhoopStatus = Readonly<{
  configured: boolean;
  connected: boolean;
  linkedAt: string | null;
  lastSyncAt: string | null;
}>;

export type SubjectWhoopDeps = {
  readonly resolveActorId: () => Promise<string | null>;
  readonly findAppUserId: (clerkId: string) => Promise<string | null>;
  readonly requireOtherSubject: (userId: string, subjectId: string) => Promise<unknown>;
};

type Context = { params: Promise<{ subjectId: string }> };

const notFound = () =>
  NextResponse.json({ error: "No such person on this twin." }, { status: 404 });

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : "unknown";

/** The owner and the subject, or the response that ends the request. */
const resolveSubject = async (
  deps: SubjectWhoopDeps,
  context: Context,
): Promise<
  | Readonly<{ ok: true; clerkId: string; userId: string; subjectId: string }>
  | Readonly<{ ok: false; response: Response }>
> => {
  const clerkId = await deps.resolveActorId();
  if (!clerkId) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Sign in first." }, { status: 401 }),
    };
  }
  const userId = await deps.findAppUserId(clerkId);
  if (!userId) {
    return {
      ok: false,
      response: NextResponse.json({ error: "User record missing." }, { status: 400 }),
    };
  }
  const { subjectId } = await context.params;
  try {
    await deps.requireOtherSubject(userId, subjectId);
  } catch {
    return { ok: false, response: notFound() };
  }
  return { ok: true, clerkId, userId, subjectId };
};

export const createSubjectWhoopStatusHandler = (
  deps: SubjectWhoopDeps & {
    readonly getStatus: (
      userId: string,
      subjectId: string,
    ) => Promise<SubjectWhoopStatus>;
  },
) => {
  return async (_request: Request, context: Context) => {
    const who = await resolveSubject(deps, context);
    if (!who.ok) return who.response;
    return NextResponse.json(await deps.getStatus(who.userId, who.subjectId));
  };
};

export const createSubjectWhoopUnlinkHandler = (
  deps: SubjectWhoopDeps & {
    readonly disconnect: (userId: string, subjectId: string) => Promise<void>;
  },
) => {
  return async (_request: Request, context: Context) => {
    const who = await resolveSubject(deps, context);
    if (!who.ok) return who.response;
    await deps.disconnect(who.userId, who.subjectId);
    return NextResponse.json({ ok: true });
  };
};

/**
 * The subject's latest Whoop summary as `{ whoop }`, the shape the twin's
 * vitals loader reads from `/api/wearables/summary`. One `personal.read` row
 * goes first; when it cannot be written nothing is sent.
 */
export const createSubjectWhoopSummaryHandler = (
  deps: SubjectWhoopDeps & {
    readonly getLatestSummary: (
      userId: string,
      subjectId: string,
    ) => Promise<WhoopSummary | null>;
    readonly auditPersonalRead: (read: PersonalRead) => Promise<unknown>;
    readonly logError: (message: string, errorName: string) => void;
  },
) => {
  return async (_request: Request, context: Context) => {
    const who = await resolveSubject(deps, context);
    if (!who.ok) return who.response;
    try {
      const whoop = await deps.getLatestSummary(who.userId, who.subjectId);
      await deps.auditPersonalRead({
        actor: who.clerkId,
        purpose: "subject-whoop-summary",
        rowCount: whoop ? 1 : 0,
      });
      return NextResponse.json({ whoop });
    } catch (error) {
      deps.logError("[whoop] subject summary failed", errorName(error));
      return NextResponse.json({ error: "Could not load Whoop." }, { status: 502 });
    }
  };
};
