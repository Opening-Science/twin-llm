"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { useCopy } from "@/infrastructure/locale/locale-provider";
import { MAIN_PAGES, type MainPage, mainPageOf } from "@/infrastructure/site-pages";
import {
  BodyIcon,
  ChatIcon,
  HeartIcon,
  MenuIcon,
  TodayIcon,
} from "@/infrastructure/ui-kit/nav-icons";

import { SHELL_COPY } from "./shell-copy";

/**
 * The four main pages: along the bottom on a phone, in a narrow bar on the
 * left from 768px, which also holds Search and the corner menu's button. The
 * open page is marked by a shape behind its icon and by weight, never by
 * colour alone. Tapping it again goes back to its start.
 */

export const PAGE_LINK: Readonly<
  Record<
    MainPage,
    Readonly<{ href: string; Icon: (props: { className?: string }) => ReactNode }>
  >
> = {
  today: { href: "/today", Icon: TodayIcon },
  body: { href: "/digital-twin", Icon: BodyIcon },
  ask: { href: "/", Icon: ChatIcon },
  health: { href: "/health", Icon: HeartIcon },
};

export const PageBar = ({
  searchButton,
  taskBadge,
  menuOpen,
  onMenu,
}: Readonly<{
  searchButton: ReactNode;
  /** Finished tasks not seen yet, on Ask, where Tasks is. */
  taskBadge: ReactNode;
  menuOpen: boolean;
  onMenu: () => void;
}>) => {
  const current = mainPageOf(usePathname());
  const copy = useCopy(SHELL_COPY);
  return (
    <div className="page-bar">
      <nav aria-label={copy.pagesLabel} className="page-bar-pages">
        {MAIN_PAGES.map((page) => {
          const { href, Icon } = PAGE_LINK[page];
          return (
            <Link
              key={page}
              href={href}
              className="page-bar-item"
              aria-current={page === current ? "page" : undefined}
            >
              <span className="page-bar-icon">
                <Icon className="size-5" />
              </span>
              {copy.mainPages[page]}
              {page === "ask" && <span className="page-bar-badge">{taskBadge}</span>}
            </Link>
          );
        })}
      </nav>
      <div className="page-bar-tools">
        {searchButton}
        <button
          type="button"
          className="page-bar-item"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          onClick={onMenu}
        >
          <span className="page-bar-icon">
            <MenuIcon className="size-5" />
          </span>
          {copy.menu}
        </button>
      </div>
    </div>
  );
};
