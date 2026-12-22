import { clerkMiddleware } from "@clerk/nextjs/server";
import { type NextFetchEvent, NextResponse, type NextRequest } from "next/server";

import { isWebsiteOnlyPath } from "@/infrastructure/website-only";
import { syntheaHostRoute } from "@/features/synthea/synthea-host-route";
import { SYNTHEA_HOST_HEADER } from "@/features/synthea/synthea-paths";
import { guardThreadRequest } from "@/features/threads/thread-protection";
import {
  authOffRefusalResponse,
  checkAuthOffRequest,
} from "@/infrastructure/auth-off-request-guard";
import {
  isAppMode,
  isAuthDisabled,
  isSyntheaOnlyServer,
  launchTokenSetting,
  syntheaEnv,
} from "@/infrastructure/env";
import {
  checkLaunchToken,
  type LaunchToken,
  launchRefusalResponse,
  readLaunchToken,
} from "@/infrastructure/launch-token";

/**
 * Next 16's request hook (formerly `middleware.ts`).
 *
 * Signed-in deployments run through Clerk. With auth off there is no Clerk at
 * all, so the request is first held to "this machine, this app" by
 * `checkAuthOffRequest`. Thread pages get the Arcjet thread rules either way.
 *
 * Requests for the generator's host (`SYNTHEA_HOST`) are answered first and
 * never reach the rest of the app: that host serves the public Synthea
 * generator only, which needs no sign-in and holds no personal data
 * (`features/synthea/synthea-host-route.ts`). A server run with auth off under
 * the production override (`isSyntheaOnlyServer`) is that host and nothing
 * else: every other request is not found, so no `Host` header a client sends
 * through a reverse proxy can reach the rest of the app.
 *
 * With the Mac app's launch key set (`TWINLLM_LAUNCH_TOKEN`,
 * infrastructure/launch-token.ts), every request without its cookie is
 * refused first, with a bare 403, before any of the above. The Mac app's own
 * server (`TWINLLM_APP=1`) then answers the website's own parts, the Lab and
 * the Synthea generator, not found (features/app-mode/website-only.ts).
 *
 * One route is left out: `POST /api/gbd/imports` takes GBD files up to 1 GB
 * (#434). Next buffers in memory every request body the proxy sees and cuts
 * it at `proxyClientMaxBodySize` (next.config.ts), so that route gets its
 * body unbuffered and makes the same checks itself
 * (`features/gbd/gbd-upload-gate.ts`). Every other route keeps the limit.
 */
const applyThreadRules = async (request: NextRequest): Promise<Response> => {
  const isThreadPage = request.nextUrl.pathname.startsWith("/t/");
  const refused = isThreadPage ? await guardThreadRequest(request) : null;
  return refused ?? NextResponse.next();
};

const signedInProxy = clerkMiddleware((_auth, request) => applyThreadRules(request));

const notFound = (): Response =>
  new Response("Not found.", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });

/** How this server runs; read from the env by `proxy`, passed in by tests. */
export type ProxySetup = Readonly<{
  authDisabled: boolean;
  syntheaOnly: boolean;
  syntheaHost: string;
  launch: LaunchToken;
  appMode: boolean;
}>;

// Logged once per process: a key too short to trust refuses every request.
let saidTooShort = false;

/** The generator host's answer, or null for a request to any other host. */
const syntheaHostResponse = (
  request: NextRequest,
  syntheaHost: string,
): Response | null => {
  const route = syntheaHostRoute(
    request.headers.get("host"),
    request.nextUrl.pathname,
    syntheaHost,
  );
  if (route.kind === "other-host") return null;
  if (route.kind === "not-found") return notFound();
  const headers = new Headers(request.headers);
  headers.set(SYNTHEA_HOST_HEADER, "1");
  if (route.kind === "pass") return NextResponse.next({ request: { headers } });
  const url = request.nextUrl.clone();
  url.pathname = route.pathname;
  return NextResponse.rewrite(url, { request: { headers } });
};

export const handleRequest = async (
  request: NextRequest,
  event: NextFetchEvent,
  setup: ProxySetup,
): Promise<Response> => {
  const launchRefusal = checkLaunchToken(request, setup.launch);
  if (launchRefusal !== null) {
    if (launchRefusal === "too-short" && !saidTooShort) {
      saidTooShort = true;
      console.error("[proxy] TWINLLM_LAUNCH_TOKEN is too short; refusing every request");
    }
    return launchRefusalResponse();
  }
  if (setup.appMode && isWebsiteOnlyPath(request.nextUrl.pathname)) return notFound();
  const synthea = syntheaHostResponse(request, setup.syntheaHost);
  if (synthea !== null) return synthea;
  if (setup.syntheaOnly) return notFound();
  if (!setup.authDisabled)
    return (await signedInProxy(request, event)) ?? NextResponse.next();

  const refusal = checkAuthOffRequest(request);
  if (refusal !== null) {
    console.warn(`[proxy] auth-off request refused (${refusal.reason})`);
    return authOffRefusalResponse(refusal);
  }
  return applyThreadRules(request);
};

const proxy = (request: NextRequest, event: NextFetchEvent): Promise<Response> =>
  handleRequest(request, event, {
    authDisabled: isAuthDisabled(),
    syntheaOnly: isSyntheaOnlyServer(),
    syntheaHost: syntheaEnv().host,
    launch: readLaunchToken(launchTokenSetting()),
    appMode: isAppMode(),
  });

export default proxy;

export const config = {
  // Everything except Next's own files, the site icon and the folders of
  // `public/`, and the GBD upload (see above; `/api/gbd/imports/<sha256>`
  // stays in). Left out by folder, not by a path's ending: a page at
  // `/docs/x.csv` must still pass the launch key (docs/mac-app.md).
  matcher: [
    "/((?!_next/|favicon\\.ico$|brand/|fonts/|geo/|recap/|api/gbd/imports/?$).*)",
  ],
};
