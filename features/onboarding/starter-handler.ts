import { z } from "zod";

import { helpNeeded } from "@/infrastructure/crisis-check";
import { helpSentence } from "@/infrastructure/crisis-help";

import { isDataChoiceId, isRoleId, MAX_INTEREST_LENGTH } from "./onboarding-steps";
import {
  encodeStarterEvent,
  STARTER_EVENTS_TYPE,
  type StarterEvent,
} from "./starter-progress";
import { generateStarterQuestions, type StarterGenerate } from "./starter-questions";

/**
 * POST /api/onboarding/starters, as a factory, so the route file only wires
 * the real model call and tests pass fakes (no mock.module).
 *
 * The answer is always 200 with three questions once the request is valid:
 * a model that fails or is slow falls back to fixed starters, and the person
 * never sees a provider error. It comes as one JSON event per line
 * (`starter-progress.ts`): the steps and the model's reasoning as they
 * happen, then the result. A refused request is a plain JSON error.
 */

export type StarterHandlerDeps = Readonly<{
  resolveActorId: () => Promise<string | null>;
  findAppUserId: (clerkId: string) => Promise<string | null>;
  /** Display names of the sources this user has linked. */
  loadLinkedNames: (appUserId: string) => Promise<readonly string[]>;
  /**
   * The model call; `hasLinkedData` lets the provider policy refuse it, and
   * `actor` is who a personal-data audit event is written for.
   */
  generate: (hasLinkedData: boolean, actor: string) => StarterGenerate;
  timeoutMs: number;
  logError: (message: string, errorName: string) => void;
  /** Rate limit and bot check, as for chat; a Response means refused. */
  guard?: (request: Request, clerkId: string) => Promise<Response | null>;
  /** The clock, so the time limit is tested without waiting. */
  now?: () => number;
}>;

const bodySchema = z.object({
  roles: z.array(z.string()).max(10),
  dataChoice: z.string().nullable(),
  interest: z.string().max(MAX_INTEREST_LENGTH * 2),
});

export const createStarterQuestionsHandler =
  (deps: StarterHandlerDeps) =>
  async (request: Request): Promise<Response> => {
    // The model's time counts from here, so the guard and the sources read
    // come out of it and the page never gives up before the server does.
    const now = deps.now ?? Date.now;
    const arrived = now();
    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json(
        { error: "That request didn't look right. Try again." },
        { status: 400 },
      );
    }

    // The interest is free text that goes to the model, so it is checked first.
    const help = helpNeeded(parsed.data.interest);
    if (help !== null) {
      return Response.json({ error: helpSentence(help) }, { status: 400 });
    }

    const clerkId = await deps.resolveActorId();
    if (!clerkId) {
      return Response.json(
        { error: "Sign in to get starter questions." },
        { status: 401 },
      );
    }

    const blocked = deps.guard ? await deps.guard(request, clerkId) : null;
    if (blocked) return blocked;

    const encoder = new TextEncoder();
    // Stops the model when the page cancels its reading (Skip, Try again or
    // leaving), as well as when the request itself is aborted.
    const cancelled = new AbortController();
    const stopped = AbortSignal.any([request.signal, cancelled.signal]);
    const stream = new ReadableStream<Uint8Array>({
      cancel: () => cancelled.abort(),
      start: async (controller) => {
        const send = (event: StarterEvent) => {
          // The person may have skipped or left; their request's signal stops the model.
          if (stopped.aborted) return;
          try {
            controller.enqueue(encoder.encode(encodeStarterEvent(event)));
          } catch {
            // The stream is already closed: nothing to tell.
          }
        };
        send({ type: "step", step: "interest" });

        const linked = await deps
          .findAppUserId(clerkId)
          .then((appUserId) => (appUserId ? deps.loadLinkedNames(appUserId) : []))
          .catch((error: unknown) => {
            deps.logError(
              "[onboarding] could not read linked sources",
              error instanceof Error ? error.name : "unknown",
            );
            return [];
          });

        const result = await generateStarterQuestions(
          {
            roles: parsed.data.roles.filter(isRoleId),
            dataChoice: isDataChoiceId(parsed.data.dataChoice)
              ? parsed.data.dataChoice
              : null,
            interest: parsed.data.interest.slice(0, MAX_INTEREST_LENGTH),
            connected: linked,
          },
          {
            generate: deps.generate(linked.length > 0, clerkId),
            timeoutMs: Math.max(0, deps.timeoutMs - (now() - arrived)),
            logError: deps.logError,
            abortSignal: stopped,
            onProgress: (progress) =>
              send(
                progress.kind === "step"
                  ? { type: "step", step: progress.step }
                  : { type: "reasoning", delta: progress.delta },
              ),
          },
        );
        send({ type: "result", result });
        try {
          controller.close();
        } catch {
          // Already closed by the reader going away.
        }
      },
    });

    return new Response(stream, {
      headers: { "content-type": STARTER_EVENTS_TYPE, "cache-control": "no-store" },
    });
  };
