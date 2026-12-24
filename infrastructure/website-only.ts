/**
 * What only the website serves (docs/mac-app.md). The Mac app's server
 * (`TWINLLM_APP=1`) answers these paths not found: the Lab, whose
 * evaluation runs, ratings and benchmarks stay with the website, and the
 * public Synthea generator, which runs Java and is a tool of the website's.
 * Pure, so the proxy and the tests share it.
 */
const WEBSITE_ONLY: readonly string[] = ["/lab", "/synthea", "/api/synthea"];

/** True for each path above and anything under it after a slash (`/labx` is not). */
export const isWebsiteOnlyPath = (pathname: string): boolean =>
  WEBSITE_ONLY.some((root) => pathname === root || pathname.startsWith(`${root}/`));

/** What a Lab action says when the Mac app's server is asked to run it. */
export const WEBSITE_ONLY_MESSAGE = "The Lab is on the website only, not in the Mac app.";
