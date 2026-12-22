import "server-only";

import { cookies } from "next/headers";

import { launchTokenSetting } from "./env";
import { checkLaunchCookie, LAUNCH_COOKIE, readLaunchToken } from "./launch-token";

/**
 * The launch key checked again where a page is drawn (docs/mac-app.md). The
 * proxy's matcher leaves out paths that end like a static file (`.csv`,
 * `.zip`, `.svg` …), whether or not a file is there, so a page path such as
 * `/docs/x.csv` reaches the layouts without passing the proxy. Every layout
 * that reads data calls this first, before any query: Next renders layouts
 * side by side, so a check in the root layout alone would not stop a nested
 * one from reading.
 *
 * True when the request must not be drawn. Without the key, always false.
 */
export const launchCookieRefused = async (
  setting: string | undefined = launchTokenSetting(),
): Promise<boolean> => {
  const launch = readLaunchToken(setting);
  if (launch.kind === "off") return false;
  const given = (await cookies()).get(LAUNCH_COOKIE)?.value ?? null;
  return checkLaunchCookie(given, launch) !== null;
};
