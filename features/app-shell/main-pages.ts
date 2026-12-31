/**
 * The website's four main pages, in order, and which of them an address
 * belongs to. Pure. Their names are in `shell-copy.ts`, one per language, and
 * are the same words as on the iPhone and Android.
 *
 * Settings, Privacy, Memory, Lab, Models, Docs and Get started belong to none:
 * they open from the corner menu.
 */

export const MAIN_PAGES = ["today", "body", "ask", "health"] as const;

export type MainPage = (typeof MAIN_PAGES)[number];

/** The addresses of each page. `/` is the ask page itself, never what is under it. */
const ADDRESSES: Readonly<Record<MainPage, readonly string[]>> = {
  today: [
    "/dashboard",
    "/digital-twin/your-day",
    "/digital-twin/your-10-days",
    "/digital-twin/recap",
  ],
  body: ["/digital-twin", "/scans"],
  ask: ["/t", "/customize", "/customize/skills", "/customize/agents", "/customize/tasks"],
  health: [
    "/health-map",
    "/wearables",
    "/connectors",
    "/data",
    "/customize/connectors",
    "/customize/data",
  ],
};

/** Below a main page's address, but opened from the corner menu. */
const CORNER: readonly string[] = [
  "/customize/memory",
  "/customize/privacy",
  "/customize/settings",
  // The synthetic cohort and its training conversations are research (Lab).
  "/customize/data/cohort",
];

const isAtOrUnder = (path: string, address: string): boolean =>
  path === address || path.startsWith(`${address}/`);

/** The main page an address belongs to, by its longest match; null for the corner menu's. */
export const mainPageOf = (path: string | null): MainPage | null => {
  if (path === null) return null;
  if (path === "/") return "ask";
  if (CORNER.some((address) => isAtOrUnder(path, address))) return null;
  let found: MainPage | null = null;
  let length = 0;
  for (const page of MAIN_PAGES)
    for (const address of ADDRESSES[page])
      if (address.length > length && isAtOrUnder(path, address)) {
        found = page;
        length = address.length;
      }
  return found;
};
