/**
 * The website's pages: one list for the search box and for the four main
 * pages, so the two can't drift apart. Pure.
 *
 * The four names are in `features/app-shell/shell-copy.ts`, one per language,
 * the same words as on the iPhone and Android.
 */

export const MAIN_PAGES = ["today", "body", "ask", "health"] as const;

export type MainPage = (typeof MAIN_PAGES)[number];

export type SitePage = Readonly<{
  /** As the search box shows it. */
  title: string;
  href: string;
  /** More words the search box finds it by. */
  keywords: string;
  /** The main page it belongs to; null when it opens from the corner menu. */
  on: MainPage | null;
}>;

/** In the search box's order. The Lab's parts come from the Lab's own list. */
export const SITE_PAGES: readonly SitePage[] = [
  { title: "TwinLLM", href: "/", keywords: "new chat, compare models", on: "ask" },
  {
    title: "Today",
    href: "/today",
    keywords: "readings, last night, Your Day, Twin Recap",
    on: "today",
  },
  {
    title: "Health",
    href: "/health",
    keywords: "test results, records, wearables, scans, genome, sources",
    on: "health",
  },
  {
    title: "Dashboard",
    href: "/dashboard",
    keywords: "overview, wearables, Oura, twin, recent chats",
    on: "today",
  },
  {
    title: "Customize",
    href: "/customize",
    keywords: "skills, agents, your data, import, connectors",
    on: "ask",
  },
  {
    title: "Customize · Agents",
    href: "/customize/agents",
    keywords: "roster, agent, auto, router, general, diet, sleep, trainer",
    on: "ask",
  },
  {
    title: "Customize · Connectors",
    href: "/customize/connectors",
    keywords: "wearables, Oura, Whoop, Google Health, Ark, genome",
    on: "health",
  },
  {
    title: "Customize · Memory",
    href: "/customize/memory",
    keywords: "twin notes, compact, load notes into new chats",
    on: null,
  },
  {
    title: "Customize · Tasks",
    href: "/customize/tasks",
    keywords: "scheduled, schedule a skill, daily, weekly, notify",
    on: "ask",
  },
  {
    title: "Customize · Privacy",
    href: "/customize/privacy",
    keywords:
      "consent, training, what left this computer, what left this machine, disclosure record",
    on: null,
  },
  {
    title: "Customize · Settings",
    href: "/customize/settings",
    keywords: "knowledge sources, live lookups, PubMed, Ensembl, safe defaults",
    on: null,
  },
  {
    title: "Customize · New skill",
    href: "/customize/skills/new",
    keywords: "make a skill, own skill",
    on: "ask",
  },
  {
    title: "Digital Twin",
    href: "/digital-twin",
    keywords: "body, anatomy, organs, 3D",
    on: "body",
  },
  {
    title: "Digital Twin · Your Day",
    href: "/digital-twin/your-day",
    keywords: "Twin Replay, replay a day, ten days, sleep, heart rate",
    on: "today",
  },
  {
    title: "Digital Twin · Twin Recap",
    href: "/digital-twin/recap",
    keywords: "recap, story, last days, where you moved",
    on: "today",
  },
  {
    title: "Health map",
    href: "/health-map",
    keywords: "links, sleep, training, what goes with what",
    on: "health",
  },
  {
    title: "Scans",
    href: "/scans",
    keywords: "open-data scans, examples, organ outlines, sizes",
    on: "body",
  },
  {
    title: "Customize · Data",
    href: "/customize/data",
    keywords: "your imports, synthetic cohort",
    on: "health",
  },
  {
    title: "Synthetic cohort · Overview",
    href: "/customize/data/cohort",
    keywords: "synthetic people, totals, sex and age, measurements",
    on: null,
  },
  {
    title: "Synthetic cohort · Subjects",
    href: "/customize/data/cohort/subjects",
    keywords: "synthetic people list",
    on: null,
  },
  {
    title: "Synthetic cohort · Training data",
    href: "/customize/data/cohort/training",
    keywords: "training conversations",
    on: null,
  },
  { title: "Models", href: "/models", keywords: "catalogue, Ollama", on: null },
  {
    title: "Lab",
    href: "/lab",
    keywords:
      "verify local only, audit chain, model digests, checksums, SBOM, heart rhythm simulations, evaluation runs, benchmark, second rating",
    on: null,
  },
  { title: "Docs", href: "/docs", keywords: "documentation", on: null },
  { title: "Get started", href: "/start", keywords: "setup, onboarding", on: null },
];

const isAtOrUnder = (path: string, address: string): boolean =>
  path === address || path.startsWith(`${address}/`);

/** The ask page itself: a new chat, or a saved one. */
export const isChatPath = (path: string | null): boolean =>
  path !== null && (path === "/" || isAtOrUnder(path, "/t"));

/**
 * The main page an address belongs to: that of the listed page it is, or is
 * under (`/digital-twin/organ/brain` is on Body). Null for the corner menu's
 * pages and for an address that is not listed.
 */
export const mainPageOf = (path: string | null): MainPage | null => {
  if (path === null) return null;
  // A saved chat is the ask page, which itself is `/` and has nothing under it.
  if (isChatPath(path)) return "ask";
  const [nearest] = SITE_PAGES.filter(({ href }) => isAtOrUnder(path, href)).sort(
    (a, b) => b.href.length - a.href.length,
  );
  return nearest?.on ?? null;
};
