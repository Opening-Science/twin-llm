import type { IncomingMessage, RequestListener } from "node:http";

/**
 * The sidecar's handler behind Node's HTTP server: a size limit on the body,
 * and a request whose caller has gone is aborted, so work that nobody waits
 * for any more can be left out.
 */

const MAX_BODY_BYTES = 4 * 1024 * 1024;

/** The request's body, or null once it passes the size limit. */
const readBody = (request: IncomingMessage): Promise<Buffer | null> =>
  new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        request.removeAllListeners("data");
        request.resume();
        resolve(null);
      } else chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });

export const sidecarListener =
  (handle: (request: Request) => Promise<Response>): RequestListener =>
  (request, response) => {
    const gone = new AbortController();
    response.on("close", () => {
      if (!response.writableEnded) gone.abort();
    });
    void (async () => {
      const body = await readBody(request);
      if (body === null) {
        response.writeHead(413, {
          "content-type": "application/json",
          connection: "close",
        });
        response.end(
          JSON.stringify({
            error: { message: "The body is too large.", type: "too_large" },
          }),
        );
        return;
      }
      const answer = await handle(
        new Request(`http://127.0.0.1${request.url ?? "/"}`, {
          method: request.method ?? "GET",
          headers: { "content-type": request.headers["content-type"] ?? "" },
          signal: gone.signal,
          ...(body.length > 0 ? { body: new Uint8Array(body) } : {}),
        }),
      );
      if (gone.signal.aborted) return;
      response.writeHead(answer.status, Object.fromEntries(answer.headers.entries()));
      response.end(Buffer.from(await answer.arrayBuffer()));
    })().catch((error: unknown) => {
      if (!gone.signal.aborted) {
        console.error(
          `request failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      response.destroy();
    });
  };
