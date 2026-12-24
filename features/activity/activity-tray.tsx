"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Switch } from "@/infrastructure/ui-kit/switch";

import {
  type Activity,
  finishSentence,
  ordered,
  pillCount,
  pillLabel,
  pillWords,
  progressPercent,
  progressWords,
  readActivity,
  upsert,
} from "@/infrastructure/activity/activity-model";
import {
  notifySupport,
  type NotifyChoice,
  type NotifySupport,
  readNotifyChoice,
  setNotifyChoice,
  shouldNotify,
  showNotification,
} from "./activity-notify";

/**
 * The activity tray (docs/activity.md): one events feed for the whole shell,
 * a small pill in the corner while there are jobs (below lg a ring with the
 * number in the header row), and a list of them when
 * opened, with the switch for browser notifications. Nothing shows while
 * there is no job, and nothing while the vault is locked.
 */

const STATE_WORDS: Readonly<Record<Activity["state"], string>> = {
  running: "Running",
  done: "Finished",
  failed: "Did not finish",
};

const clock = (ms: number): string =>
  new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

const whenWords = (activity: Activity): string =>
  activity.endedAt === null
    ? `since ${clock(activity.startedAt)}`
    : `at ${clock(activity.endedAt)}`;

/** The feed: the viewer's jobs, kept current; each change is also handed to `onChange`. */
const useActivityFeed = (onChange: (activity: Activity) => void): readonly Activity[] => {
  const [jobs, setJobs] = useState<readonly Activity[]>([]);
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    const source = new EventSource("/api/activity/events");
    source.addEventListener("snapshot", (event) => {
      const data = JSON.parse((event as MessageEvent<string>).data) as { jobs?: unknown };
      const read = Array.isArray(data.jobs) ? data.jobs.map(readActivity) : [];
      setJobs(read.filter((one): one is Activity => one !== null));
    });
    source.addEventListener("job", (event) => {
      const activity = readActivity(JSON.parse((event as MessageEvent<string>).data));
      if (activity === null) return;
      setJobs((list) => upsert(list, activity, Date.now()));
      onChange(activity);
    });
    source.addEventListener("locked", () => setJobs([]));
    return () => source.close();
  }, [onChange]);
  return jobs;
};

export const ActivityTray = () => {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<NotifyChoice>("off");
  const [support, setSupport] = useState<NotifySupport>("unsupported");
  const [said, setSaid] = useState("");

  const [onChange] = useState(() => (activity: Activity) => {
    if (activity.state === "running") return;
    setSaid(finishSentence(activity));
    const page = {
      choice: readNotifyChoice(),
      hidden: document.visibilityState === "hidden",
      support: notifySupport(),
    };
    if (shouldNotify(activity, page)) showNotification(activity);
  });
  const jobs = ordered(useActivityFeed(onChange));
  const pill = pillWords(jobs);
  const count = pillCount(jobs);
  const label = pillLabel(jobs) ?? undefined;
  const running = jobs.some((one) => one.state === "running");

  return (
    <div className="activity-tray-region">
      <p role="status" aria-live="polite" className="sr-only">
        {said}
      </p>
      {pill !== null && (
        <div className="activity-tray">
          {open && (
            <section
              id="activity-list"
              aria-label="Activity"
              className="activity-panel surface"
            >
              <h2 className="text-sm font-medium">Activity</h2>
              <ul className="activity-list">
                {jobs.map((job) => (
                  <li key={job.id} className="activity-row">
                    <span className="activity-dot" data-state={job.state} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{job.label}</span>
                      <span className="text-muted-foreground block text-xs">
                        {[
                          `${STATE_WORDS[job.state]} ${whenWords(job)}`,
                          progressWords(job),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      {job.state === "running" && job.progress !== null && (
                        <span
                          role="progressbar"
                          aria-label={`${job.label}: ${progressWords(job)}`}
                          aria-valuemin={0}
                          aria-valuemax={job.progress.total}
                          aria-valuenow={job.progress.done}
                          className="activity-progress"
                        >
                          <span style={{ width: `${progressPercent(job)}%` }} />
                        </span>
                      )}
                    </span>
                    {job.href !== null && (
                      <Link
                        href={job.href}
                        className="chip"
                        onClick={() => setOpen(false)}
                      >
                        Open
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
              {support !== "unsupported" && (
                <div className="activity-notify">
                  <span className="text-xs">
                    {support === "blocked"
                      ? "Notifications are blocked in this browser's settings."
                      : "Notify me when a job finishes while this tab is hidden"}
                  </span>
                  {support !== "blocked" && (
                    <Switch
                      checked={choice === "on"}
                      label="Notify me when a job finishes while this tab is hidden"
                      onChange={(next) => {
                        void setNotifyChoice(next ? "on" : "off").then((held) => {
                          setChoice(held);
                          setSupport(notifySupport());
                        });
                      }}
                    />
                  )}
                </div>
              )}
            </section>
          )}
          <button
            type="button"
            className="activity-pill surface"
            aria-label={label}
            aria-expanded={open}
            aria-controls="activity-list"
            onClick={() => {
              // Read here, not on mount: the switch only shows once the panel is open.
              setChoice(readNotifyChoice());
              setSupport(notifySupport());
              setOpen((was) => !was);
            }}
          >
            <span
              className="activity-dot max-lg:hidden"
              data-state={running ? "running" : "done"}
              aria-hidden
            />
            <span className="text-xs max-lg:hidden">{pill}</span>
            {/* Below lg: a small ring with the number, in the header row. */}
            <span
              className="activity-ring"
              data-state={running ? "running" : "done"}
              aria-hidden
            >
              <svg viewBox="0 0 24 24" focusable="false">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 2a10 10 0 0 1 9.5 13.1" />
              </svg>
              <span>{count?.count}</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
