import "server-only";

import { cookies } from "next/headers";

import { launchTokenSetting } from "./env";
import { checkLaunchCookie, LAUNCH_COOKIE, readLaunchToken } from "./launch-token";

/**
 * The launch key checked again where a page is drawn (docs/mac-app.md), as a
 * second guard behind the proxy. Every layout that reads data calls this
 * first, before any query: Next renders layouts side by side, so a check in
 * one layout does not stop another from reading. The root layout reads no
 * data and does not call it, because it is also drawn while the site is
 * built, where the server's settings are not read.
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
