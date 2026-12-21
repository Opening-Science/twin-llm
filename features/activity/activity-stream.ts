import { type ActivityHub, visibleTo } from "@/infrastructure/activity/activity-hub";
import { type Activity } from "@/infrastructure/activity/activity-model";

/**
 * The local events feed (docs/activity.md): Server-Sent Events of one
 * viewer's jobs, for the shell's tray and the Mac companion.
 *
 *   retry: 30000          wait half a minute before reconnecting
 *   event: snapshot       data: {"jobs":[Activity…]}, on connect
 *   event: job            data: Activity, each time one changes
 *   event: locked         data: {}, then the stream ends
 *   : beat                a comment every 25 s, so proxies keep it open
 *
 * While the viewer's vault is locked the feed says `locked` and ends, as
 * the task notice answers zero: it never keeps the vault open, and a
 * locked vault shows no jobs.
 */

export const HEARTBEAT_MS = 25_000;
export const RETRY_MS = 30_000;

export type StreamDeps = Readonly<{
  hub: ActivityHub;
  actorId: string;
  /** Whether the viewer's vault is open now; always true outside personal mode. */
  unlocked: () => boolean;
  /** Calls `fn` every `ms`; the returned function stops it. */
  every: (fn: () => void, ms: number) => () => void;
  signal?: AbortSignal;
}>;

const frame = (event: string, data: unknown): string =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

export const activityStream = (deps: StreamDeps): Response => {
  const encoder = new TextEncoder();
  // Mutable on purpose: how to stop listening, set once the stream starts.
  const stops: Array<() => void> = [];
  const stopAll = () => stops.splice(0).forEach((stop) => stop());

  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      const send = (text: string): boolean => {
        try {
          controller.enqueue(encoder.encode(text));
          return true;
        } catch {
          stopAll();
          return false;
        }
      };
      const end = () => {
        stopAll();
        try {
          controller.close();
        } catch {
          // Already closed by the reader.
        }
      };
      send(`retry: ${RETRY_MS}\n\n`);
      if (!deps.unlocked()) {
        send(frame("locked", {}));
        end();
        return;
      }
      send(frame("snapshot", { jobs: deps.hub.listFor(deps.actorId) }));
      stops.push(
        deps.hub.subscribe((owner, activity: Activity) => {
          if (!visibleTo(owner, deps.actorId)) return;
          if (!deps.unlocked()) {
            send(frame("locked", {}));
            end();
            return;
          }
          send(frame("job", activity));
        }),
      );
      stops.push(
        deps.every(() => {
          if (!deps.unlocked()) {
            send(frame("locked", {}));
            end();
            return;
          }
          send(": beat\n\n");
        }, HEARTBEAT_MS),
      );
      deps.signal?.addEventListener("abort", end, { once: true });
    },
    cancel: stopAll,
  });

  return new Response(body, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store, no-transform",
      connection: "keep-alive",
    },
  });
};
