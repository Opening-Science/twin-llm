"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useId } from "react";

import { useCopy } from "@/infrastructure/locale/locale-provider";

import { CORNER_LINKS, type CornerLink, isCurrentLink } from "./corner-menu";
import { SHELL_COPY } from "./shell-copy";

/**
 * The corner menu: the lock first, so it never sits under a list, then
 * Search, the pages that are not in the bar, and the account, language and
 * theme. Pieces other features own come in as slots from the shell layout.
 */

export type CornerMenuSlots = Readonly<{
  /** Null when this copy has no lock. */
  lock: ReactNode;
  searchRow: ReactNode;
  brand: ReactNode;
  controls: ReactNode;
  /** Shown to a signed-out viewer when sign-in is configured; null otherwise. */
  signIn: ReactNode;
}>;

export const CornerMenuPanel = ({
  research,
  slots,
  closeButton,
}: Readonly<{
  /** The research links this server has (`researchLinksFor`). */
  research: readonly CornerLink[];
  slots: CornerMenuSlots;
  closeButton: ReactNode;
}>) => {
  const path = usePathname();
  const copy = useCopy(SHELL_COPY);
  const researchId = useId();

  const row = ({ key, href, newTab }: CornerLink) =>
    newTab ? (
      <a key={key} href={href} target="_blank" rel="noreferrer" className="nav-link">
        {copy.corner[key]}
        <span className="sr-only">{copy.newTab}</span>
      </a>
    ) : (
      <Link
        key={key}
        href={href}
        className="nav-link"
        aria-current={isCurrentLink(href, path) ? "page" : undefined}
      >
        {copy.corner[key]}
      </Link>
    );

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 pr-3 pl-5">
        <span className="font-display text-xl tracking-tight">TwinLLM</span>
        {closeButton}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {slots.lock !== null && <div className="corner-menu-lock">{slots.lock}</div>}
        {slots.searchRow}
        <nav aria-label={copy.menu}>
          {CORNER_LINKS.map(row)}
          <h2 id={researchId} className="text-eyebrow px-2.5 pt-5 pb-1">
            {copy.research}
          </h2>
          <div role="group" aria-labelledby={researchId}>
            {research.map(row)}
          </div>
        </nav>
      </div>
      <div className="border-border flex shrink-0 flex-wrap items-center gap-2 border-t px-4 py-3">
        {slots.brand}
        <div className="ml-auto flex items-center gap-1">
          {slots.signIn}
          {slots.controls}
        </div>
      </div>
    </div>
  );
};
