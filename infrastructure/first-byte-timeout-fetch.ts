/**
 * A `fetch` for a model call that gives up when the answer has not started
 * after `timeoutMs`: no response headers, or headers but no first body byte.
 *
 * vLLM can send headers at once and then stall before the first token, so the
 * timer runs until the first body chunk, not just until the headers. The abort
 * reason is a `TimeoutError`, which the AI SDK treats as an abort and does not
 * retry, so a silent stall fails once instead of three times. Once the
 * first byte is in, or the caller aborts, the timer is cleared and a slow
 * answer is left to stream for as long as it needs.
 *
 * With `idleTimeoutMs` (local Ollama models) the body is also given up when
 * no new chunk has come for that long after the first: a model that started
 * and then hangs fails too, with its own message, instead of streaming
 * nothing forever. Each chunk starts the idle timer again.
 *
 * Pure: `fetch` and the timer are passed in, so tests need no network, no
 * real waiting and no `server-only`.
 */

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** The two timer calls this needs; `setTimeout` / `clearTimeout` outside tests. */
export type TimerPort = Readonly<{
  set: (run: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}>;

const SYSTEM_TIMER: TimerPort = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export const FIRST_BYTE_TIMEOUT_MESSAGE = "The model sent nothing before the time limit";
export const IDLE_TIMEOUT_MESSAGE = "The model stopped sending before the time limit";

/** What the person reads when a model call ran out of time; the column then offers Try again. */
export const MODEL_TIMED_OUT_SENTENCE = "This model didn't answer in time.";

const timeoutError = (message: string): DOMException =>
  new DOMException(message, "TimeoutError");

/** Whether an error is, or was caused by, one of these time limits (any `TimeoutError`). */
export const isTimeoutError = (error: unknown): boolean => {
  for (let at = error, depth = 0; at !== null && at !== undefined && depth < 5; depth++) {
    if (typeof at !== "object") return false;
    if ((at as { name?: unknown }).name === "TimeoutError") return true;
    at = (at as { cause?: unknown }).cause;
  }
  return false;
};

export const withFirstByteTimeout =
  (
    deps: Readonly<{
      fetch: Fetch;
      timeoutMs: number;
      /** Left out, no limit once the first byte is in. */
      idleTimeoutMs?: number;
      timer?: TimerPort;
    }>,
  ): Fetch =>
  async (input, init) => {
    const timer = deps.timer ?? SYSTEM_TIMER;
    const timeout = new AbortController();
    const caller = init?.signal ?? null;
    let onBodyTimeout: (() => void) | null = null;

    let handle = timer.set(
      () => timeout.abort(timeoutError(FIRST_BYTE_TIMEOUT_MESSAGE)),
      deps.timeoutMs,
    );
    const idleMs = deps.idleTimeoutMs;
    const restartIdle = (ms: number): void => {
      timer.clear(handle);
      handle = timer.set(() => timeout.abort(timeoutError(IDLE_TIMEOUT_MESSAGE)), ms);
    };
    const stopTimer = (): void => {
      timer.clear(handle);
      caller?.removeEventListener("abort", stopTimer);
      if (onBodyTimeout) timeout.signal.removeEventListener("abort", onBodyTimeout);
    };
    caller?.addEventListener("abort", stopTimer, { once: true });

    const signal = caller ? AbortSignal.any([caller, timeout.signal]) : timeout.signal;

    let response: Response;
    try {
      response = await deps.fetch(input, { ...init, signal });
    } catch (error) {
      stopTimer();
      // A fetch that ignores the signal's reason still fails as a timeout.
      throw timeout.signal.aborted ? timeout.signal.reason : error;
    }

    if (!response.body) {
      stopTimer();
      return response;
    }

    const reader = response.body.getReader();
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const fail = () => {
          controller.error(timeout.signal.reason);
          reader.cancel(timeout.signal.reason).catch(() => undefined);
        };
        onBodyTimeout = fail;
        if (timeout.signal.aborted) fail();
        else timeout.signal.addEventListener("abort", fail, { once: true });
      },
      pull: async (controller) => {
        let chunk: Awaited<ReturnType<typeof reader.read>>;
        try {
          chunk = await reader.read();
        } catch (error) {
          stopTimer();
          throw error;
        }
        if (timeout.signal.aborted) return;
        if (chunk.done) {
          stopTimer();
          controller.close();
          return;
        }
        if (idleMs === undefined) stopTimer();
        else restartIdle(idleMs);
        controller.enqueue(chunk.value);
      },
      cancel: (reason) => {
        stopTimer();
        return reader.cancel(reason);
      },
    });
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
