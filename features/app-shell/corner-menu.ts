/**
 * What the corner menu leads to, in order: the pages that are not one of the
 * four in the bar. Pure. Their names are in `shell-copy.ts`, one per language.
 */

export type CornerKey =
  | "settings"
  | "privacy"
  | "memory"
  | "docs"
  | "start"
  | "models"
  | "lab"
  | "cohort"
  | "kiosk"
  | "generator";

export type CornerLink = Readonly<{
  key: CornerKey;
  href: string;
  /** A page without the bar, so it opens in a tab of its own. */
  newTab?: true;
}>;

export const CORNER_LINKS: readonly CornerLink[] = [
  { key: "settings", href: "/customize/settings" },
  { key: "privacy", href: "/customize/privacy" },
  { key: "memory", href: "/customize/memory" },
  { key: "docs", href: "/docs" },
  { key: "start", href: "/start" },
];

/** Under the heading "Research". */
export const RESEARCH_LINKS: readonly CornerLink[] = [
  { key: "models", href: "/models" },
  { key: "lab", href: "/lab" },
  { key: "cohort", href: "/customize/data/cohort" },
  { key: "kiosk", href: "/kiosk", newTab: true },
  { key: "generator", href: "/synthea", newTab: true },
];

/** The Mac app's server has neither the Lab nor the generator (docs/mac-app.md). */
export const researchLinksFor = (appMode: boolean): readonly CornerLink[] =>
  RESEARCH_LINKS.filter(
    ({ key }) => !(appMode && (key === "lab" || key === "generator")),
  );

/** Current on its own address and anything under it (`/models/x`, never `/modelsx`). */
export const isCurrentLink = (href: string, path: string | null): boolean =>
  path !== null && (path === href || path.startsWith(`${href}/`));
