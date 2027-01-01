import { describe, expect, test } from "bun:test";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";

import { LocaleProvider } from "@/infrastructure/locale/locale-provider";
import { SITE_PAGES } from "@/infrastructure/site-pages";
import { ThreadHistoryProvider } from "@/infrastructure/thread-history-store";

import { AppFrame } from "./app-frame";
import { CORNER_LINKS, RESEARCH_LINKS } from "./corner-menu";
import { CornerMenuPanel } from "./corner-menu-panel";
import { ASK_LINKS } from "./threads-panel";

/** The links only ask for a router to be there; nothing here navigates. */
const router: AppRouterInstance = {
  back: () => {},
  forward: () => {},
  refresh: () => {},
  push: () => {},
  replace: () => {},
  prefetch: () => {},
  bfcacheId: "",
};

const at = (path: string, shown = true): string =>
  renderToStaticMarkup(
    <AppRouterContext.Provider value={router}>
      <PathnameContext.Provider value={path}>
        <LocaleProvider locale="en">
          <ThreadHistoryProvider>
            <AppFrame
              initialThreadsShown={shown}
              threads={{
                threads: [],
                renderedAt: "2027-01-01T12:00:00Z",
                signedIn: true,
                vaultLocked: false,
                taskBadge: null,
                signIn: null,
              }}
              research={RESEARCH_LINKS}
              menu={{
                lock: null,
                searchRow: null,
                brand: null,
                controls: null,
                signIn: null,
              }}
              searchButton={null}
              footer={null}
            >
              <p>page</p>
            </AppFrame>
          </ThreadHistoryProvider>
        </LocaleProvider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );

/** The links in the bar, and which one is marked as open. */
const bar = (html: string) => {
  const nav = /<nav aria-label="Main pages".*?<\/nav>/s.exec(html)?.[0] ?? "";
  const links = [...nav.matchAll(/<a [^>]*>/g)].map(([tag]) => tag);
  const href = (tag: string) => /href="([^"]+)"/.exec(tag)?.[1];
  return {
    all: links.map(href),
    open: links.filter((tag) => tag.includes('aria-current="page"')).map(href),
  };
};

describe("the frame", () => {
  test("the bar has the four pages on every page and marks the open one", () => {
    for (const [path, open] of [
      ["/today", ["/today"]],
      ["/digital-twin/organ/brain", ["/digital-twin"]],
      ["/t/abc", ["/"]],
      ["/customize/connectors", ["/health"]],
      ["/customize/settings", []],
    ] as const)
      expect(bar(at(path))).toEqual({
        all: ["/today", "/digital-twin", "/", "/health"],
        open: [...open],
      });
  });

  test("the threads stand beside the ask page only, unless they are hidden", () => {
    expect(at("/")).toContain('data-threads="column"');
    expect(at("/t/abc")).toContain('class="shell-threads"');
    expect(at("/", false)).toContain('data-threads="button"');
    expect(at("/", false)).not.toContain('class="shell-threads"');
    expect(at("/", false)).toContain("shell-threads-button");
    expect(at("/today")).not.toContain("shell-threads");
  });
});

test("the corner menu shows the lock before anything else", () => {
  const html = renderToStaticMarkup(
    <LocaleProvider locale="en">
      <CornerMenuPanel
        research={RESEARCH_LINKS}
        closeButton={null}
        slots={{
          lock: <i>lock</i>,
          searchRow: <i>search</i>,
          brand: null,
          controls: null,
          signIn: null,
        }}
      />
    </LocaleProvider>,
  );
  expect(html.indexOf("lock</i>")).toBeGreaterThan(0);
  expect(html.indexOf("lock</i>")).toBeLessThan(html.indexOf("search</i>"));
  expect(html.indexOf("search</i>")).toBeLessThan(html.indexOf("/customize/settings"));
});

test("the links beside the threads are listed pages on Ask", () => {
  const ask = SITE_PAGES.filter(({ on }) => on === "ask").map(({ href }) => href);
  for (const { href } of ASK_LINKS) expect(ask).toContain(href);
  expect(CORNER_LINKS.filter(({ href }) => ask.includes(href))).toEqual([]);
});
