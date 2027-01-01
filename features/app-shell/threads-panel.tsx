"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useId, useMemo, useSyncExternalStore } from "react";

import { useCopy } from "@/infrastructure/locale/locale-provider";
import { formatNumber } from "@/infrastructure/format-measure";
import { mergeRecentThreads, type ShellThread } from "@/infrastructure/recent-threads";
import { useThreadHistory } from "@/infrastructure/thread-history-store";
import { PlusIcon } from "@/infrastructure/ui-kit/nav-icons";

import { dayKey, groupByDay, type ViewerDay } from "./day-groups";
import { SHELL_COPY } from "./shell-copy";
import { threadIdOfPath } from "./thread-crumb";

/**
 * The viewer's threads, with the skills, agents and tasks that go with asking.
 * A column beside the ask page on a wide screen, a dialog below that.
 */

export type ThreadsData = Readonly<{
  threads: readonly ShellThread[];
  /** When the server drew the page, ISO 8601: the day used until the browser's is known. */
  renderedAt: string;
  signedIn: boolean;
  vaultLocked: boolean;
  /** Finished tasks not seen yet, beside Tasks. */
  taskBadge: ReactNode;
  /** Shown to a signed-out viewer when sign-in is configured; null otherwise. */
  signIn: ReactNode;
}>;

/** What belongs to asking besides the threads. */
export const ASK_LINKS = [
  { key: "skills", href: "/customize" },
  { key: "agents", href: "/customize/agents" },
  { key: "tasks", href: "/customize/tasks" },
] as const;

const MINUTE_MS = 60_000;
const everyMinute = (onChange: () => void) => {
  const timer = setInterval(onChange, MINUTE_MS);
  return () => clearInterval(timer);
};

const viewerZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * The viewer's own calendar day and time zone. The server and the first
 * browser render use UTC and the server's clock, so hydration matches; the
 * browser then regroups in its own zone and checks for a new day each minute.
 */
const useViewerDay = (renderedAt: string): ViewerDay => {
  const serverDay = `UTC|${dayKey(new Date(renderedAt), "UTC")}`;
  const snapshot = useSyncExternalStore(
    everyMinute,
    () => {
      const timeZone = viewerZone();
      return `${timeZone}|${dayKey(new Date(), timeZone)}`;
    },
    () => serverDay,
  );
  const [timeZone = "UTC", today = ""] = snapshot.split("|");
  return { timeZone, today };
};

export const ThreadsPanel = ({
  data,
  headerControl,
}: Readonly<{
  data: ThreadsData;
  /** Hides the column, or closes the dialog. */
  headerControl: ReactNode;
}>) => {
  const copy = useCopy(SHELL_COPY);
  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 pr-3 pl-5">
        <Link href="/" className="font-display rounded-sm text-xl tracking-tight">
          TwinLLM
        </Link>
        {headerControl}
      </div>
      <nav aria-label={copy.askLabel} className="flex shrink-0 flex-col px-3 pb-4">
        {ASK_LINKS.map(({ key, href }) => (
          <Link key={key} href={href} className="nav-link">
            {copy.ask[key]}
            {key === "tasks" && data.taskBadge}
          </Link>
        ))}
      </nav>
      <YourThreads data={data} path={usePathname()} />
    </div>
  );
};

const YourThreads = ({
  data,
  path,
}: Readonly<{ data: ThreadsData; path: string | null }>) => {
  const headingId = useId();
  const copy = useCopy(SHELL_COPY);
  const { touched, hidden } = useThreadHistory();
  const viewer = useViewerDay(data.renderedAt);
  const merged = useMemo(
    () => mergeRecentThreads(data.threads, touched, hidden),
    [data.threads, touched, hidden],
  );
  const openId = threadIdOfPath(path);

  const body = (): ReactNode => {
    if (!data.signedIn) {
      return data.signIn === null ? null : (
        <div className="flex flex-col items-start gap-2 px-2.5 text-sm">
          <p className="text-muted-foreground">{copy.signIn}</p>
          {data.signIn}
        </div>
      );
    }
    if (data.vaultLocked) {
      return <p className="text-muted-foreground px-2.5 text-sm">{copy.locked}</p>;
    }
    if (merged.length === 0) {
      return <p className="text-muted-foreground px-2.5 text-sm">{copy.empty}</p>;
    }
    return groupByDay(merged, viewer).map((group) => {
      const groupId = `${headingId}-${group.label.replace(" ", "-")}`;
      return (
        <div key={group.label} className="mb-4">
          <h3 id={groupId} className="text-muted-foreground px-2.5 pb-1 text-xs">
            {copy.days[group.label]}
          </h3>
          <ul aria-labelledby={groupId} className="flex flex-col">
            {group.threads.map((thread) => (
              <li key={thread.id}>
                <Link
                  href={`/t/${encodeURIComponent(thread.id)}`}
                  className="nav-link gap-2 py-1.5"
                  aria-current={thread.id === openId ? "page" : undefined}
                >
                  <span className="min-w-0 flex-1 truncate">
                    {thread.title.trim() === "" ? copy.untitledThread : thread.title}
                  </span>
                  <span className="text-muted-foreground shrink-0 font-mono text-xs">
                    <span className="sr-only">, </span>
                    {copy.models(
                      formatNumber(thread.modelCount, 0),
                      thread.modelCount === 1,
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      );
    });
  };

  return (
    <section
      aria-labelledby={headingId}
      className="border-border mx-3 min-h-0 flex-1 overflow-y-auto border-t pt-4 pb-2"
    >
      <div className="mb-3 flex items-center justify-between px-2.5">
        <h2 id={headingId} className="text-eyebrow">
          {copy.yourThreads}
        </h2>
        {data.signedIn && (
          <Link
            href="/"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 rounded-sm text-xs"
          >
            <PlusIcon className="size-3.5" />
            {copy.newThread}
          </Link>
        )}
      </div>
      {body()}
    </section>
  );
};
