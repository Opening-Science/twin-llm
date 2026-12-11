/**
 * How much of a request body Next buffers for `proxy.ts` (`proxyClientMaxBodySize`
 * in `next.config.ts`). A route behind the proxy sees at most this much: a larger
 * body arrives silently cut. A route that takes large bodies refuses one that
 * reaches the limit with a 413, rather than failing later on a cut body with the
 * wrong error. Pure, so the config file (which runs outside Next) shares it.
 */
export const PROXY_BODY_LIMIT = "52mb";

/** The same limit in bytes, as Next reads "52mb" (1 MB = 1024 × 1024 bytes). */
export const PROXY_BODY_LIMIT_BYTES = 52 * 1024 * 1024;

/** True when a Content-Length header declares a body the proxy would cut. */
export const declaresOverProxyLimit = (
  contentLength: string | null,
  limit: number = PROXY_BODY_LIMIT_BYTES,
): boolean => {
  const declared = Number(contentLength ?? "NaN");
  return Number.isFinite(declared) && declared >= limit;
};

/** True when a received body reached the limit, so it may have been cut. */
export const reachedProxyLimit = (
  byteLength: number,
  limit: number = PROXY_BODY_LIMIT_BYTES,
): boolean => byteLength >= limit;
