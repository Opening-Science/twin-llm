import { draftHref, INCOGNITO_HREF } from "@/infrastructure/shell-links";
import { SITE_PAGES, type SitePage } from "@/infrastructure/site-pages";

import type { SearchItem } from "./search-model";

/**
 * What the search box can list without asking the server: the pages
 * (`infrastructure/site-pages.ts`), the `/` commands and the two actions.
 * Built once per request by the shell layout from the Lab's parts and the
 * viewer's runnable commands, then matched in the browser by `matchItems`.
 * Pure.
 */

export type LabPage = Readonly<{ title: string; line: string; path: string }>;
export type CommandEntry = Readonly<{ name: string; description: string }>;

const page = ({ title, href, keywords }: Omit<SitePage, "on">): SearchItem => ({
  kind: "page",
  id: href,
  title,
  detail: href,
  href,
  keywords,
});

/**
 * With `lab` null (the Mac app's server) no Lab page is offered, and with
 * `scansOff` (the person's "CT scans" switch) no Scans page.
 */
export const pageItems = (
  lab: readonly LabPage[] | null,
  scansOff = false,
): readonly SearchItem[] =>
  SITE_PAGES.filter(
    ({ href }) => !(lab === null && href === "/lab") && !(scansOff && href === "/scans"),
  ).flatMap((entry) => [
    page(entry),
    ...(entry.href === "/lab" ? (lab ?? []) : []).map(({ title, line, path }) =>
      page({ title: `Lab · ${title}`, href: path, keywords: line }),
    ),
  ]);

/** Each opens a new chat with the command typed in; nothing is sent. */
export const commandItems = (commands: readonly CommandEntry[]): readonly SearchItem[] =>
  commands.map(({ name, description }) => ({
    kind: "command",
    id: `/${name}`,
    title: `/${name}`,
    detail: description,
    href: draftHref(name),
  }));

export const ACTION_ITEMS: readonly SearchItem[] = [
  { kind: "action", id: "new-chat", title: "New chat", href: "/" },
  {
    kind: "action",
    id: "new-incognito-chat",
    title: "New incognito chat",
    detail: "not saved, only models on this computer",
    href: INCOGNITO_HREF,
  },
];

export type StaticSearchItems = Readonly<{
  pages: readonly SearchItem[];
  commands: readonly SearchItem[];
  actions: readonly SearchItem[];
}>;

export const staticSearchItems = (
  input: Readonly<{
    lab: readonly LabPage[] | null;
    scansOff: boolean;
    commands: readonly CommandEntry[];
  }>,
): StaticSearchItems => ({
  pages: pageItems(input.lab, input.scansOff),
  commands: commandItems(input.commands),
  actions: ACTION_ITEMS,
});
