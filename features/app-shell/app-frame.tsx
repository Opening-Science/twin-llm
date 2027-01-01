"use client";

import { usePathname } from "next/navigation";
import {
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import { htmlLang } from "@/infrastructure/locale/locale";
import { useCopy } from "@/infrastructure/locale/locale-provider";
import { isChatPath } from "@/infrastructure/site-pages";
import { CrossIcon } from "@/infrastructure/ui-kit/icons";
import { ChatIcon, MenuIcon, SidebarIcon } from "@/infrastructure/ui-kit/nav-icons";
import { DESKTOP_UP } from "@/infrastructure/ui-kit/screens";

import type { CornerLink } from "./corner-menu";
import { CornerMenuPanel, type CornerMenuSlots } from "./corner-menu-panel";
import { PageBar } from "./page-bar";
import { SHELL_COPY } from "./shell-copy";
import { ThreadBar } from "./thread-bar";
import { threadsCookie } from "./threads-column";
import { type ThreadsData, ThreadsPanel } from "./threads-panel";

/**
 * The frame every shell page sits in. It fills the viewport exactly; only
 * the main region scrolls. The four pages are a bar at the bottom of a phone
 * and on the left from 768px; everything else is in the corner menu. The
 * threads belong to the ask page: a column from 1024px, which can be hidden,
 * and a button that opens them as a dialog otherwise. The research footer is
 * a row under the page, never over it.
 */

/** The language of the pages' own words, so a screen reader in German mode reads them as English. */
const PAGES_LANG = htmlLang("en");

type OpenDialog = "menu" | "threads" | null;

export const AppFrame = ({
  initialThreadsShown,
  threads,
  research,
  menu,
  searchButton,
  footer,
  children,
}: Readonly<{
  initialThreadsShown: boolean;
  threads: ThreadsData;
  /** The corner menu's research links this server has. */
  research: readonly CornerLink[];
  menu: CornerMenuSlots;
  searchButton: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}>) => {
  const onAsk = isChatPath(usePathname());
  const copy = useCopy(SHELL_COPY);
  const [threadsShown, setThreadsShown] = useState(initialThreadsShown);
  const [open, setOpen] = useState<OpenDialog>(null);
  const opener = useRef<Element | null>(null);
  const threadsButton = useRef<HTMLButtonElement>(null);
  const hideButton = useRef<HTMLButtonElement>(null);
  const wasShown = useRef(initialThreadsShown);

  const show = useCallback((dialog: OpenDialog) => {
    opener.current = document.activeElement;
    setOpen(dialog);
  }, []);

  const showColumn = useCallback((shown: boolean) => {
    // Written on each change, never on first render.
    document.cookie = threadsCookie(shown);
    setThreadsShown(shown);
  }, []);

  // Hiding or showing the column takes away the button that had the focus: it
  // goes to the one that undoes it.
  useEffect(() => {
    if (wasShown.current === threadsShown) return;
    wasShown.current = threadsShown;
    const focused = document.activeElement;
    if (threadsShown) {
      if (focused === threadsButton.current) hideButton.current?.focus();
    } else if (focused === null || focused === document.body) {
      threadsButton.current?.focus();
    }
  }, [threadsShown]);

  const openThreads = useCallback(() => {
    if (window.matchMedia(DESKTOP_UP).matches) showColumn(true);
    else show("threads");
  }, [show, showColumn]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key !== "." || open !== null) return;
      event.preventDefault();
      if (!onAsk) show("menu");
      else if (threadsShown && window.matchMedia(DESKTOP_UP).matches) showColumn(false);
      else openThreads();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onAsk, open, openThreads, show, showColumn, threadsShown]);

  const close = () => {
    setOpen(null);
    // Back to the button, unless the Search row has already moved focus into
    // the search box.
    const focused = document.activeElement;
    if (focused !== null && focused !== document.body) return;
    if (opener.current instanceof HTMLElement) opener.current.focus();
  };

  return (
    <div
      className="shell-frame"
      data-threads={onAsk ? (threadsShown ? "column" : "button") : undefined}
    >
      <a href="#main" className="skip-link">
        {copy.skipToContent}
      </a>

      <PageBar
        searchButton={searchButton}
        taskBadge={threads.taskBadge}
        menuOpen={open === "menu"}
        onMenu={() => show("menu")}
      />

      <button
        type="button"
        className="shell-corner"
        aria-label={copy.openMenu}
        title={copy.openMenu}
        aria-haspopup="dialog"
        aria-expanded={open === "menu"}
        onClick={() => show("menu")}
      >
        <MenuIcon className="size-[18px]" />
      </button>

      {onAsk && (
        <button
          ref={threadsButton}
          type="button"
          className="shell-threads-button"
          title={`${copy.yourThreads} (Ctrl+.)`}
          aria-expanded={open === "threads"}
          onClick={openThreads}
        >
          <ChatIcon className="size-[18px]" />
          <span>{copy.yourThreads}</span>
        </button>
      )}

      {onAsk && threadsShown && (
        <aside className="shell-threads" aria-label={copy.yourThreads}>
          <ThreadsPanel
            data={threads}
            headerControl={
              <button
                ref={hideButton}
                type="button"
                className="shell-icon-button"
                aria-label={copy.hideThreads}
                title={`${copy.hideThreads} (Ctrl+.)`}
                onClick={() => showColumn(false)}
              >
                <SidebarIcon className="size-[18px]" />
              </button>
            }
          />
        </aside>
      )}

      {/* A page with German words of its own sets its own lang. */}
      <main id="main" tabIndex={-1} lang={PAGES_LANG} className="shell-main">
        <ThreadBar />
        {children}
      </main>

      {footer}

      {open === "menu" && (
        <SideDialog label={copy.menu} closeLabel={copy.closeMenu} onClose={close}>
          {(closeButton) => (
            <CornerMenuPanel research={research} slots={menu} closeButton={closeButton} />
          )}
        </SideDialog>
      )}
      {open === "threads" && (
        <SideDialog
          label={copy.yourThreads}
          closeLabel={copy.closeThreads}
          onClose={close}
        >
          {(closeButton) => <ThreadsPanel data={threads} headerControl={closeButton} />}
        </SideDialog>
      )}
    </div>
  );
};

/** A modal down the left edge. Mounted only while open. */
const SideDialog = ({
  label,
  closeLabel,
  onClose,
  children,
}: Readonly<{
  label: string;
  closeLabel: string;
  onClose: () => void;
  children: (closeButton: ReactNode) => ReactNode;
}>) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (!element.open) element.showModal();
    // Start on the close button rather than the first link.
    closeButton.current?.focus();
    const onBackdrop = (event: globalThis.MouseEvent) => {
      if (event.target === element) element.close();
    };
    element.addEventListener("click", onBackdrop);
    return () => element.removeEventListener("click", onBackdrop);
  }, []);

  const close = () => dialog.current?.close();

  // Following a link (or the Search row) closes this first. Capture, so it is
  // gone before search opens its own box.
  const follow = (event: MouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest("a[href], [data-closes-panel]") !== null) close();
  };

  return (
    <dialog ref={dialog} aria-label={label} className="shell-menu" onClose={onClose}>
      <div className="h-full" onClickCapture={follow}>
        {children(
          <button
            ref={closeButton}
            type="button"
            aria-label={closeLabel}
            className="shell-icon-button"
            onClick={close}
          >
            <CrossIcon className="size-4" />
          </button>,
        )}
      </div>
    </dialog>
  );
};
