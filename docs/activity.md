# Activity tray and events feed

Long work shows in one place: a small pill on every shell page while a job runs or has
just finished, opening into a list of jobs. On a wide screen it sits bottom right, in the
research footer's right margin, which is kept free for it. Below the lg width (phones and
tablets, [phone-view.md](phone-view.md)) it is a small ring with the number at the right end
of the header row, read out as "1 job running", and its list opens downwards. The same jobs
go out on a local events feed, which the tray reads and a Mac companion may read too.

Code: `infrastructure/activity/` (the job record, the hub, how features publish),
`features/activity/` (the feed, the tray, the browser notification),
`features/lab/lab-activity.ts` (the Lab's runs), `app/api/activity/`.

## What counts as a job

| Kind         | Where it comes from                                                                                                      | Owner                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `task`       | A scheduled task's run (`features/tasks/scheduler-runtime.ts`), from start to end.                                       | The task's owner.                                                                  |
| `generator`  | A Synthea generator run (`features/synthea`), from queued to done or failed.                                             | Whoever started it, signed in. A run started by nobody signed in shows in no tray. |
| `evaluation` | An evaluation run started from the command line, seen by its output folder's file times every 10 s while a feed is open. | None: every viewer, as the Lab page shows it.                                      |
| `cohort`     | A Synthea cohort built from the command line, seen the same way.                                                         | None.                                                                              |

Imports that answer in one request (GPX, scans, genome) and the wearable history walk
have no job yet.

## The job

```ts
type Activity = {
  id: string; // stable for one run: running, then done or failed
  kind: "task" | "generator" | "evaluation" | "cohort";
  state: "running" | "done" | "failed";
  label: string; // fixed words, below
  startedAt: number; // epoch ms
  endedAt: number | null;
  href: string | null; // where the result is in the app: a path, or null
  pausable: boolean; // a process of its own that the Mac companion may pause
  notify: boolean; // whether a finish may raise a notification outside the page
  run: string | null; // an evaluation's folder under evaluation/runs/; null otherwise
  pid: number | null; // a running evaluation's process id; null otherwise
  progress: { done: number; total: number } | null; // an evaluation's count; null otherwise
};
```

New kinds and fields may be added; none is renamed or removed. A reader ignores a kind it
does not know.

## Names: the fixed word table

| Kind         | Label                   | Finished                          | Did not finish                     |
| ------------ | ----------------------- | --------------------------------- | ---------------------------------- |
| `task`       | `Scheduled /<skill>`    | `Scheduled /sleep finished.`      | `Scheduled /sleep did not finish.` |
| `generator`  | `Synthea generator run` | `Synthea generator run finished.` | `… did not finish.`                |
| `evaluation` | `Evaluation run`        | `Evaluation run finished.`        | `… did not finish.`                |
| `cohort`     | `Synthea cohort`        | `Synthea cohort finished.`        | `… did not finish.`                |

These are the only words a job carries. A skill's name is the one part that varies, as
the task toast already shows it. A job never holds a health value, a question, an answer,
a file name or a person's name, so the tray, the notification and the feed may show all
of it.

## Pausing

`pausable` is a flag only: there is no pause route. It is true for `evaluation` and
`cohort`, which run as processes of their own started from the command line; the Mac
companion pauses and resumes them by process id. `task` and `generator` run inside the
server and are never pausable.

The process id comes from the run itself: `bun run eval` writes its own id to
`evaluation/runs/<run-id>/pid` as the run starts and removes the file as the process
exits, Ctrl-C and a kill included. An evaluation job carries it as `pid` only while the
run is running; once `meta.json` is there, or the run has gone quiet and failed, `pid` is
null even if a crash left the file behind. A process id can be reused after a crash, so
the Mac companion checks that the process is alive and is the evaluation runner before it
pauses. Nothing in a run's results or `meta.json` uses the file.

## Progress

An evaluation job carries `progress`: how many result lines the run has written out of
how many it will write, such as `{"done":32,"total":650}`, for the tray and the Mac
companion's Dynamic Island ("Evaluation 32/650"). It is counts only, never what a line
says.

- `total`: `bun run eval` writes it to `evaluation/runs/<run-id>/total` before the first
  item (items, times their repeats, times models), and removes the file with `pid` as the
  process exits. Nothing in a run's results or `meta.json` uses it.
- `done`: the newline bytes in the run's `results.jsonl`, counted and never decoded, at
  most `total`. A line still being written is not counted.
- While the run is going, a change in the count is published at the next look, every
  10 s. Once `meta.json` is there the job is done and shows `total` of `total`; a run that
  stopped keeps the last count seen.
- The tray shows the count after the job's words, such as "Running since 09:27 · 32 of
  650", with a thin bar under it while the run goes on.
- The Lab watcher remembers the run it has seen for as long as the server process lives,
  so a watcher started again for a new viewer carries on the same job instead of opening a
  second one.
- `progress` is null until the `total` file is there, for a run started before this
  existed, and for every other kind. Training and benchmark jobs are not in the feed yet.

A cohort's `pid` is null for now: cohorts are started by `synthea:generate`, `synthea:s7`
or the generator page, and none of them writes one yet. Pausing a cohort waits for that.

## The feed

`GET /api/activity/events` is Server-Sent Events, for the viewer who asks:

```
retry: 30000

event: snapshot
data: {"jobs":[Activity, …]}

event: job
data: Activity

: beat

event: locked
data: {}
```

- `snapshot` comes first, with the viewer's jobs, running ones first.
- `job` comes each time one of them changes; the same `id` replaces the earlier one.
- `: beat` is a comment every 25 seconds.
- `locked` means the vault is locked: the feed ends, and the reader waits `retry` before
  asking again. A locked vault shows no jobs.

`GET /api/activity` answers the same list once, as `{"jobs":[…]}`.

**The Mac companion** reads the feed from a hidden web view in its own window, which holds
that window's vault session: the unlock cookie `twinllm_unlock` (`Path=/`, `HttpOnly`,
`SameSite=Strict`, set in `features/vault/vault-handlers.ts`). The app never reads, copies
or stores the cookie, and shows no real-mode jobs after `locked`. A change to the cookie's
name, path or SameSite breaks it, so the Mac app's work must hear of one first.

Who may read it: the feed goes through the same proxy as every route, so with sign-in off
it answers only on this machine, and with sign-in on only a signed-in viewer, who sees
their own jobs and the ownerless ones. In personal mode the browser's vault session decides
at the start, so a reader without it gets `locked`. Nothing is stored: a restart starts
from an empty list. Finished jobs stay an hour, and at most 12 per owner.

## Browser notifications

Off until switched on in the tray's list, which asks the browser's permission. Then a job
that finishes while the tab is hidden raises a notification with the job's finish sentence
from the table above and nothing else; a click brings the tab forward and opens the result.
A scheduled task notifies only if its own bell is on. The choice stays in this browser
(`localStorage`). Screen readers hear each finish from the tray's status line.
