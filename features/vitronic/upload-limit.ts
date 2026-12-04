/**
 * The plain sentence for a BodyLoop body the proxy would cut. Both upload
 * routes sit behind proxy.ts, so their limit is the proxy's buffer
 * (infrastructure/proxy-body-limit.ts), not the 100 MB a mesh read from the
 * scanner may reach. As base64 inside JSON, that leaves room for a GLB of
 * about 38 MB.
 */
export const UPLOAD_TOO_LARGE =
  "BodyLoop upload is too large. Each request can be up to 52 MB, which fits a mesh of about 38 MB.";
