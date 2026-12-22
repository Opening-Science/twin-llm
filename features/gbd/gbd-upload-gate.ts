import {
  type AuthOffRefusal,
  checkAuthOffRequest,
} from "@/infrastructure/auth-off-request-guard";
import { checkLaunchToken, type LaunchToken } from "@/infrastructure/launch-token";

/**
 * The checks `proxy.ts` would make, for `POST /api/gbd/imports` (#434).
 *
 * The proxy's matcher leaves that one route out: Next buffers in memory every
 * request body the proxy sees, and cuts it at `proxyClientMaxBodySize`
 * (52 MB, next.config.ts). Without the proxy the body streams straight to the
 * route, which writes it to a file as it arrives. So the route asks the same
 * questions first: a request for the Synthea generator's host (the route
 * tells, with `syntheaHostRoute`) is not found, as is every request on a
 * server that serves only the generator (`isSyntheaOnlyServer`),
 * a signed-in server refuses (GBD files are imported on a local install
 * only), and with auth off the request must come from this machine and this
 * app (`checkAuthOffRequest`). Before all of these, with the Mac app's
 * launch key set, a request without its cookie is refused, as the proxy
 * refuses it (infrastructure/launch-token.ts). Pure, so it is tested with
 * plain requests.
 */

export type GbdUploadGateRefusal =
  | Readonly<{ kind: "launch" }>
  | Readonly<{ kind: "synthea-host" }>
  | Readonly<{ kind: "synthea-only" }>
  | Readonly<{ kind: "signed-in" }>
  | Readonly<{ kind: "auth-off"; refusal: AuthOffRefusal }>;

export const checkGbdUploadRequest = (
  request: Request,
  setup: Readonly<{
    authDisabled: boolean;
    onSyntheaHost: boolean;
    syntheaOnly: boolean;
    launch: LaunchToken;
  }>,
): GbdUploadGateRefusal | null => {
  if (checkLaunchToken(request, setup.launch) !== null) return { kind: "launch" };
  if (setup.onSyntheaHost) return { kind: "synthea-host" };
  if (setup.syntheaOnly) return { kind: "synthea-only" };
  if (!setup.authDisabled) return { kind: "signed-in" };
  const refusal = checkAuthOffRequest(request);
  return refusal === null ? null : { kind: "auth-off", refusal };
};
