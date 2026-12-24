import { z } from "zod";

import type { AppendInput } from "@/packages/audit/append";

/**
 * Wearable links that move to the Mac (docs/mac-app.md, "Links made on the
 * phone"). The Mac holds every link: a link made on the paired iPhone is
 * handed to the Mac app over the paired channel, and the Mac app passes it
 * to this server, which stores it in the same connection tables, sealed the
 * same way, as a link made here. Only the Mac app's server answers; the
 * launch key, the auth-off guard and the vault gate stand in front of it.
 *
 * Tokens are never logged, echoed or written to the audit log: a refusal
 * names no field of the body.
 */

export const LINK_SOURCES = ["oura", "whoop", "google-health"] as const;
export type LinkSource = (typeof LINK_SOURCES)[number];

/** A token as one opaque string: no spaces, at most 8 KiB. */
const token = z
  .string()
  .min(1)
  .max(8192)
  .regex(/^[\x21-\x7e]+$/);

const linkBody = z
  .object({
    source: z.enum(LINK_SOURCES),
    accessToken: token,
    refreshToken: token,
    expiresAt: z.string().datetime({ offset: true }),
    scopes: z.array(z.string().min(1).max(200)).max(50),
  })
  .strict();

export type MovedLink = Readonly<{
  source: LinkSource;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  scopes: readonly string[];
}>;

/** The link in a request body, or null for anything else. */
export const parseLinkBody = (body: unknown): MovedLink | null => {
  const parsed = linkBody.safeParse(body);
  if (!parsed.success) return null;
  const { expiresAt, ...rest } = parsed.data;
  return { ...rest, expiresAt: new Date(expiresAt) };
};

export type LinkedSource = Readonly<{ source: LinkSource; linkedAt: Date }>;

export type AppLinksDeps = Readonly<{
  appMode: () => boolean;
  /** The signed-in actor (`User.clerkId`); in the Mac app, its one local person. */
  actorId: () => Promise<string | null>;
  /** `users.id` of the actor, created on first use. */
  userIdOf: (actorId: string) => Promise<string>;
  linked: (userId: string) => Promise<readonly LinkedSource[]>;
  /** Whether this Mac has the service's app settings, so it can seal and sync its link. */
  configured: (source: LinkSource) => boolean;
  /** Seals and stores a new link; only called when the source is not linked. */
  store: (userId: string, link: MovedLink) => Promise<void>;
  appendAudit: (input: AppendInput) => Promise<unknown>;
  logError: (message: string, detail: string) => void;
}>;

const NO_STORE = { "cache-control": "no-store" } as const;

const json = (body: unknown, status: number): Response =>
  Response.json(body, { status, headers: NO_STORE });

const notFound = (): Response => new Response("Not found.", { status: 404 });

const listed = (links: readonly LinkedSource[]) =>
  links.map(({ source, linkedAt }) => ({ source, linkedAt: linkedAt.toISOString() }));

/** The audit row of a moved link: which source, never a token or scope. */
export const linkMovedEvent = (actorId: string, source: LinkSource): AppendInput => ({
  actor: actorId,
  sessionId: actorId,
  subjectRef: null,
  tool: `app.link.moved.${source}`,
  args: { source },
  result: { decision: "stored" },
  rowCount: 1,
});

/**
 * Link writes for one person run one after another, so two links for the
 * same source arriving together cannot both find it unlinked: the second
 * gets 409 and the first link stays. The Mac app's server is one process.
 */
const queues = new Map<string, Promise<unknown>>();

const oneAtATime = <T>(key: string, run: () => Promise<T>): Promise<T> => {
  const previous = queues.get(key) ?? Promise.resolve();
  const next = previous.then(run, run);
  const settled = next.catch(() => undefined);
  queues.set(key, settled);
  void settled.then(() => {
    if (queues.get(key) === settled) queues.delete(key);
  });
  return next;
};

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : "unknown";

export const createAppLinksRoutes = (deps: AppLinksDeps) => {
  /** The person the request is for, or the response that refuses it. */
  const person = async (): Promise<
    Readonly<{ actorId: string; userId: string }> | Response
  > => {
    if (!deps.appMode()) return notFound();
    const actorId = await deps.actorId();
    if (actorId === null) return json({ reason: "sign-in" }, 401);
    return { actorId, userId: await deps.userIdOf(actorId) };
  };

  /**
   * `{"sources":[{"source","linkedAt"}],"accepts":[source]}`: what is linked
   * on this Mac, and which services it can take a link for.
   */
  const GET = async (): Promise<Response> => {
    const who = await person();
    if (who instanceof Response) return who;
    return json(
      {
        sources: listed(await deps.linked(who.userId)),
        accepts: LINK_SOURCES.filter((source) => deps.configured(source)),
      },
      200,
    );
  };

  /**
   * 201 `{"source","linkedAt"}` when stored; 409 `{"reason":"already-linked",
   * "source","linkedAt"}` when that source is already linked here, which then
   * stays as it is; 503 `{"reason":"not-set-up","source"}` when this Mac has
   * no app settings for that service, so the phone keeps the link;
   * 400 `{"reason":"bad-body"}`. A locked vault is refused
   * with 423 by the gate before this runs.
   */
  const POST = async (request: Request): Promise<Response> => {
    const who = await person();
    if (who instanceof Response) return who;
    const link = parseLinkBody(await request.json().catch(() => null));
    if (link === null) return json({ reason: "bad-body" }, 400);
    if (!deps.configured(link.source)) {
      return json({ reason: "not-set-up", source: link.source }, 503);
    }

    try {
      return await oneAtATime(who.userId, async () => {
        const existing = (await deps.linked(who.userId)).find(
          (linked) => linked.source === link.source,
        );
        if (existing) {
          return json(
            {
              reason: "already-linked",
              source: link.source,
              linkedAt: existing.linkedAt.toISOString(),
            },
            409,
          );
        }
        await deps.store(who.userId, link);
        // Stored is stored: a failed audit row is logged, not turned into a retry.
        await deps
          .appendAudit(linkMovedEvent(who.actorId, link.source))
          .catch((error: unknown) => {
            deps.logError("[app-links] moved link not audited", errorName(error));
          });
        const stored = (await deps.linked(who.userId)).find(
          (linked) => linked.source === link.source,
        );
        const linkedAt = (stored?.linkedAt ?? new Date()).toISOString();
        return json({ source: link.source, linkedAt }, 201);
      });
    } catch (error) {
      deps.logError("[app-links] storing a moved link failed", errorName(error));
      if (error instanceof Error && error.name === "PersonalDataLockedError") {
        return json({ reason: "locked" }, 423);
      }
      return json({ reason: "error" }, 500);
    }
  };

  return { GET, POST };
};
