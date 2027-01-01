# Skills

A skill is data plus tests: a folder under `skills/` with a `SKILL.md` and an `evals/`
folder of cases. It says what a command may read and use; the code decides what actually
runs. Plan: [chat-platform.md](chat-platform.md), section 2. Issue #41.

The `/` palette lists them and the chat runs them (#42); see "Running a skill" below.
Three built-in commands come first in the palette; see "Built-in commands" at the end.

## SKILL.md

```markdown
---
name: sleep
description: Describe a subject's sleep duration against their own recent baseline.
tools: [coverage, summary_stats, trend, baseline_deviation, knowledge_search]
sources: [cohort-records, cohort-analytics, opentwin-knowledge, wearable-context]
providers: [ollama]
views: [chart.timeseries, chart.compare]
---

Instructions for the model.
```

| Field         | Required | Meaning                                                                                                                   |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| `name`        | yes      | Lower-case letters, digits and dashes; equals the folder name.                                                            |
| `description` | yes      | One line, at most 200 characters.                                                                                         |
| `tools`       | yes      | Chat tools the skill may call. Each must belong to a listed source.                                                       |
| `sources`     | yes      | Knowledge sources from `infrastructure/knowledge-sources.ts`, plus `wearable-context`.                                    |
| `providers`   | no       | Model providers the skill may run on. Defaults to `[ollama]`, local only.                                                 |
| `views`       | no       | View kinds it may ask for: `chart.timeseries`, `chart.compare`, `biomarker.card`, `twin.body`, `table`, `map.choropleth`. |

Unknown keys are errors. Lists are `[a, b]` or indented `- item` lines. The body after
the frontmatter is the skill's instructions and may not be empty.

A source that needs another must list it too: `cohort-analytics` needs `cohort-records`,
and `wearable-analytics` needs `wearable-context` (#480), since a skill without
`wearable-context` runs with the linked wearables withheld and its wearable tools would
read nothing.

Providers never widen the data-mode policy (`infrastructure/data-mode-policy.ts`). A
skill that reads `wearable-context` cannot list a provider the policy never lets see
personal data (OpenRouter, remote GPU, Infomaniak). A provider the skill does list still
goes through the policy on every request, so Exoscale only takes personal data with
`EXOSCALE_PERSONAL_DATA=consented-pilot`.

A skill that calls a genome tool (`genome_report`, `dna_ask`, `genome_variants`) may list only `ollama`:
the genome policy never lets a genotype reach a hosted model, the consented pilot
included ([genome.md](genome.md)). `/genome` lists `genome_variants` (#307) with its
source `vcf-variants`, to look up a named variant from an imported VCF that is not in
the Ark report; its eval cases cover a lookup, synthetic mode and a VCF-only setup
(`genomeSource: none`), where `genome_variants` runs and `genome_report` is refused
(#330).

## Eval cases

One JSON file per case in `evals/`, named `lower-case-with-dashes.json`:

```json
{
  "question": "Was last week's sleep shorter than my usual?",
  "provider": "ollama",
  "dataMode": "personal",
  "wearableContext": true,
  "script": [
    {
      "tool": "baseline_deviation",
      "input": {
        "subject_ref": "…",
        "loinc": "93832-4",
        "baseline": { "start": "2025-09-24", "end": "2025-10-23" },
        "target": { "start": "2025-10-24", "end": "2025-10-30" }
      }
    },
    { "view": "chart.compare" }
  ],
  "expect": {
    "calls": ["baseline_deviation"],
    "views": ["chart.compare"],
    "refusals": []
  }
}
```

`script` is what a scripted model tries, in order. The gate applies the skill and the
policy, and the outcome must equal `expect`: the calls and views that ran, in order,
and the refusals. `provider` defaults to `ollama`, `dataMode` to `synthetic`,
`exoscalePersonalData` to `off`, `wearableContext` to `false`, `genomeSource` to
`none`.

Refusal codes:

- `provider-not-allowed-by-skill`: the provider is not in `providers`.
- `provider-not-permitted-for-data-mode`: the data-mode policy refuses the provider.
- `tool-not-allowed`: the tool is not in `tools`.
- `invalid-tool-input`: the query tool's own schema rejects the input.
- `view-not-allowed`: the view kind is not in `views`.
- `genome-not-permitted`: `genome_report` or `dna_ask` outside `dataMode: personal`
  with `genomeSource: ark` on `ollama`, or `genome_variants` outside
  `dataMode: personal` on `ollama` (#330; it needs no Ark).

The first two refuse the whole request and nothing runs. A case with `wearableContext`
for a skill that does not list `wearable-context` runs with the wearables withheld, so
they do not make the request personal. Cases may only name subjects
from the synthetic question set (`evaluation/questions.v1.json`).

## Checking

`bun run skills:check` validates every skill and runs its cases, with no network and no
real model. `bun test` runs the same check (`features/skills/skills.test.ts`), so a
malformed skill or a failing case fails CI.

The check tests the format and the gate, not a model's judgement. How well a real model
follows a skill is measured with the evaluation harness, as for the question set.

## Running a skill

The server reads `skills/` once per process (on every request in development) and
offers a skill only if it validates and every case passes; anything else is logged and
left out (`features/skills/load-skills.ts`). The `/` palette lists the offered skills
under "Skills" with their description, the sources they read and the tools they may
call (in words, `infrastructure/tool-titles.ts`, never by id), so a person sees that
before running one.

Picking a skill writes `/sleep ` into the prompt; a prompt that starts with an offered
skill, in any case (`/Sleep` is `/sleep`, as the palette matches it), is sent tagged
with it, and the rest of the text is the question (the skill's description when there
is none). On `POST /api/chat` the server, before any model call:

1. refuses any typed skill while the "Skills" switch is off or cannot be read
   (`skills-switched-off`), and a skill it does not offer (`skill-not-offered`);
2. refuses a provider the skill does not list (`provider-not-allowed-by-skill`), with a
   sentence that names the skill, shown in the answer column;
3. withholds the person's linked wearables when the skill does not list
   `wearable-context` (#480): they are not loaded, so they neither reach the model nor
   make the turn personal, and a skill lists only what it reads;
4. applies the data-mode policy as for any turn;
5. writes a `skill.<name>` audit row (skill, model, provider, allowlists; no prompt).

The turn then gets only the skill's tools, intersected with the user's sources and what
the data-mode policy left (`show_view`, `list_views` and `open_view` stay when the skill
allows a kind `show_view` draws: `chart.timeseries`, `chart.compare`, `biomarker.card`,
`table`, `twin.body` or `map.choropleth`; `show_view` refuses any other kind and the other two offer only the allowed kinds), and the skill's instructions at the end of the system prompt.
A skill that does not list `cohort-records` reads no subject through `show_view` either
(`RECORDS_NOT_IN_SKILL`).
The response document records `skill`, and the prompt shows a `/sleep` chip, also after
a reload, where it is read back from the audit row. The shared rules live in
`infrastructure/skill-gate.ts`, which the eval gate uses too.

## /trainer

> Draft — for Martin's review.

`skills/trainer` (#46) describes recovery or readiness, HRV, resting heart rate, sleep and
workouts against the person's own previous four weeks, and never says what to do. A daily
check-in compares the latest 7 days with the 28 before them through `hrv_trend`,
`resting_hr_trend`, `sleep_summary` and `training_load` (recent load compared with the
previous four weeks), and reads the vendor's readiness or recovery score from the
Available keys. A weekly review adds `chart.timeseries` charts. Every number names its
source; sources are never pooled. With no linked wearable and no synthetic subject it
says so in one sentence and stops. In synthetic mode it reads a named subject's synthetic
series; a date in the question, or `subject_window` and a first `hrv_trend`, give the day
that series ends. The chat stops after 8 steps, so a weekly review draws at most two
charts (one for a synthetic subject).

Its instructions rule out a training plan or suggestion ("push", "steady", "recover",
"you should"), injury or illness prediction, a label for the person's state and medical
claims. A question about whether or how to train gets one sentence saying /trainer does
not say that, then the check-in; a question about a dose, supplement, medicine or plan
gets one sentence and no tool call. Resting heart rate well above its previous four weeks
with HRV well below is stated plainly with "If this concerns you, talk to a clinician."
and nothing more. Local Ollama only. The eval cases cover a normal day, a weekly review,
no linked wearable, "should I train today?", a dose question, hosted providers, views it
may not draw and an unknown source; `features/skills/skills.test.ts` checks that the
rule sentences stay in the skill. Goals the person sets (#46) are not part of v1.

## /nutrition

`skills/nutrition` (#218) is the Diet specialist agent's skill and can be typed as
`/nutrition`. It describes body weight (29463-7), BMI (39156-5), glucose (2339-0), HbA1c
(4548-4) and the lipids (total 2093-3, LDL 18262-6, HDL 2085-9, triglycerides 2571-8) of
a named synthetic subject against their own earlier values. It starts with
`subject_window` and uses the subject's whole date range as the window, so a reading is
never missed by a guessed window; `observations_for_subject` lists the readings. Then: the
latest reading
(`latest_by_loinc`), the change over that window (`trend`), the last 90 days against the year
before (`baseline_deviation`), how sparse the readings are (`coverage`), one reading against
its Anchor v3 published range (`range_position`, said only as below, within or above) and
what was recorded around a named condition or medication (`values_around_event`). It may
draw one `chart.timeseries` or one `biomarker.card`. `knowledge_search` only explains a
measure. A question asking for a diet, meal plan, food list, calorie or macro target,
supplement, medicine or dose gets one fixed sentence and no tool call. It never names a
target value and never labels the person. It lists `wearable-context` because
a body weight key in the Available keys may be reported
with its date. Local Ollama only. The eval cases cover a weight change, every weight reading over the subject's window, lipids against the
range, HbA1c against a baseline with a chart, glucose around a condition, a meal plan
request, tools and views it may not use, and a hosted provider.

## /anatomy

`skills/anatomy` (#218) is the Anatomy specialist agent's skill and can be typed as
`/anatomy`. It explains where an organ or body system is and which Anchor biomarkers the
biomarker catalogue lists for that system or region, through `knowledge_search` over the
OpenTwin notes only. It reads no values and no records. To show where something is it
draws one `twin.body` view on the focus, with no subject and no window; it does not list
`cohort-records`, so `show_view` would refuse a subject. Asked for a subject's lab values,
it shows the body without them and says it reads no values. A
question asking whether something is wrong with an organ, or what a pain or a value means
for it, gets one fixed sentence ending "If this concerns you, talk to a clinician." and
no tool call. It does not list `wearable-context`, so a turn
runs with the linked wearables withheld. Local Ollama
only. The eval cases cover an organ's place, a system's markers, an organ shown on the
twin, the liver on the twin when a subject's values are asked for, a turn with linked
wearables, a "is my liver damaged?" question, tools and views it may not use, and a
hosted provider. `/nutrition` does not draw `twin.body`.

## /rhythm and /brain

`skills/rhythm` and `skills/brain` (#253) are the skills of the Heart rhythm (research) and
Brain (research) agents and can be typed as `/rhythm` and `/brain`. Both describe a named
synthetic subject's record or the linked wearables and the agent's own literature, and
never say what a person has.

- `/rhythm` reads `hrv_trend` and `resting_hr_trend` over the 90 days ending on the
  subject's last day, each source on its own, lists recorded rhythm conditions with
  `conditions_timeline`, and gives heart rate (8867-4) before and after a recorded
  condition with `values_around_event`. For a simulated rhythm recording of a synthetic
  subject it calls `rhythm_irregularity` (#288) and reports the windows past the research
  threshold, nRMSSD, turning-point ratio and flagged time share as the tool gives them,
  as a description of the recording. It may draw one `chart.timeseries`.
- `/brain` lists recorded conditions (stroke, Alzheimer's disease and others) with
  `conditions_timeline`, recorded cognition scores such as the MMSE total (72106-8) with
  `observations_for_subject`, a measure such as systolic blood pressure (8480-6) around a
  recorded condition with `values_around_event`, and, only when asked, HRV and resting
  heart rate as indirect autonomic measures. It may draw one `chart.timeseries`. For a
  question about a whole synthetic cohort, such as stroke before and after atrial
  fibrillation onset, it calls `cohort_event_rates` (#293) with the cohort the question
  names and reports events, person-years, the rate ratio and the verdict as the tool gives
  them, as a description of that cohort and the generator's rules.

Both quote literature from `knowledge_search` only word for word with its attribution
line. A question about whether the person has a rhythm condition, a stroke or dementia,
or what a reading means for them, gets one fixed sentence ending "If this concerns you,
talk to a clinician." and no tool call; a dose, medicine or plan gets another. Neither
tells the person what they have, or writes "normal", "abnormal" or a threshold for them.
Local Ollama only. The eval cases cover the wearable series, a recorded condition with
values around it, cognition scores, the literature, a question about whether the person
has a condition, a hosted provider, views they may not draw and, for `/rhythm`, a
simulated recording, and for `/brain`, a cohort question. `/brain` does not list `rhythm_irregularity`: its role does not
cover heart rhythm.

## /profile

`skills/profile` (#403) builds a GBD location or cause profile from the IHME estimates
imported on this machine: `/profile Switzerland`, `/profile cause Cardiovascular
diseases`. Its one tool, `gbd_profile`, runs a fixed sequence of audited `gbd_estimate`
calls and draws the sections itself as tables, a ranked list and a map
([gbd.md](gbd.md), "Profiles"); the model writes one short paragraph per section from
the rows the tool gives, healthy life expectancy and life expectancy first, and deaths
only when the question asks. A section that is not imported is said in one sentence,
with no number. It does not list `wearable-context`; a turn runs with the linked wearables
withheld. Local Ollama only. The eval cases cover a location, a cause, deaths when
asked, World with a linked wearable, a place and a cause together, tools and views it may
not use, and a hosted provider. Without imported estimates, or while "World disease
figures" is off in Settings (as it is at the start), the turn has no tool. The skill then
names both reasons and says how to import them.

## Built-in commands

Built-ins live in `features/commands/registry.ts`. A skill may not take a built-in's name.

- `/connect` shows the wearable rows under the prompt.
- `/compact` drafts a twin note of the saved thread for the person to edit and confirm
  (#43). Like `/twin` it starts no turn; the draft is shown under the conversation and
  nothing is stored until Save note. Refused in incognito chats
  ([twin-notes.md](twin-notes.md)).
- `/twin` shows the thread's digital twin as a card in the conversation (#168). Picking
  it, or sending `/twin` on its own with Enter or the send button, clears the prompt and
  asks no model: it starts no turn, never calls `/api/chat`, and the card is not part of
  the history any model is sent (`features/compare/prompt-bar.tsx`, `twin-card.tsx`).
  `/compact` and `/connect` sent on their own run the same way.

Which twin the card shows (`features/compare/twin-card.tsx`):

- With `DATA_MODE=synthetic`, the first synthetic subject the thread used: a
  `subject_ref` in one of its tool calls, or a subject_ref in a prompt, when that person
  is in the synthetic cohort the Demo body lists. Synthetic people have no scan, so they
  are shown on the Demo body with their lab values, as on the Digital Twin page. With
  no such person, the Demo body.
- With `DATA_MODE=personal`, Self, as the Digital Twin page shows it. When there is no
  Self twin the viewer falls back as the page does, and the label says what it shows.

The card names the twin in its header, reuses the Digital Twin page's body viewer in a
shorter view, and loads it only when a card opens, so the chat does not load three.js
until then. It collapses to a one-line chip or closes. A second `/twin` reopens the
same card and scrolls to it. Its place and collapsed state are kept per thread in
sessionStorage, never in the database. Reading the synthetic cohort list for the label
is audited like the Digital Twin page's read (`biomarkers.cohort.list`).

## Your own skills (#174)

Customize · Skills has a form for making a skill without a SKILL.md: a name, one sentence on what it does, instructions, the sources it reads and the tools it may call, the views it may draw and where its model may run (local models unless more are ticked). It is held to the same schema as a SKILL.md frontmatter (`skillFrontmatterSchema`): a tool needs its source, genome tools and wearable context never list a provider the data-mode policy would refuse, and a skill only narrows what a turn allows.

- Stored per person in `user_skills` (`features/skills/user-skill-store.ts`); only the owner lists, runs, edits or deletes it. At most 50 per person.
- It may not take the name of a shipped skill or a built-in command, so `/sleep` always means the shipped one.
- The palette, search and the chat route find shipped skills first, then the person's own (`findSkillFor`). A stored row is checked again before it runs, so one that breaks today's rules does not run.
- It has no eval cases; Customize and the palette say "Yours · not evaluated". It runs under the same gate and `skill.<name>` audit as a shipped skill.

## Scheduled tasks

Customize · Tasks (#54) runs a skill on a schedule. Nothing is scheduled until the person
makes a task, and a task's notifications start off.

A task is a skill (shipped or the person's own), a thread (a saved one, or a new one the
first run starts), a model, an optional question (empty asks with the skill's description,
as a bare `/sleep` does) and a schedule: daily or weekly at a time on the person's clock,
or every 1 to 168 hours. The time zone is the browser's when the task is made. Daily and
weekly times follow that zone's daylight saving rules: a time that does not exist on the
spring-forward night runs the gap's length later (02:30 becomes 03:30), a time that
happens twice on the fall-back night runs at the first. Every N hours counts elapsed time
and ignores clock changes (`features/tasks/schedule.ts`).

**How a run happens.** One tick loop per server process (`instrumentation.ts`,
`features/tasks/scheduler-runtime.ts`), every 15 seconds, no external cron. A due task is
claimed by moving its next run forward in the same database write that marks it running,
so a task runs at most once per slot and never twice at the same time. At most one run is
in flight when the chat model runs on this machine, two otherwise. Catch-up: a task whose
time passed while the server was down runs once, however many runs it missed, and its
next run is the first after now. A run that was in flight when the server stopped is
marked "Interrupted by a restart" and is not repeated. Pausing clears the next run;
resuming sets it from now.

**Same rules as a typed turn.** A run writes its turn with the same code as a typed prompt
(`features/compare/turn-writer.ts`), marked `scheduled`, and calls the same `startAnswer` as
`POST /api/chat` (`features/compare/answer-runtime.ts`) with the request the browser would
send for `/skill question`. The skill gate, the genome rule, the data-mode policy, the
`skill.<name>` audit row, twin notes and the disclosure ledger all apply unchanged
(`features/compare/server-handlers.test.ts` checks that the same ports are called in the same
order). A run sends only its own question, not the thread's earlier turns. Tasks always
name a saved thread, so an incognito chat cannot be scheduled. In the thread the turn
shows a Scheduled chip next to its skill.

**Locked.** In personal mode a run happens only while the owner's vault is open in this
process; checking does not count as use. Locked at the scheduled time, it is skipped and
listed as "Skipped: locked" (privacy-design 2.2).

**Audit.** Every run writes `task.run` before anything else (task id, skill, model,
scheduled time, missed runs, and `run` or `skipped: locked`; never the question). If that
row cannot be written, the model is not called. Making, pausing, resuming, deleting and the
bell write `task.create`, `task.pause`, `task.resume`, `task.delete`, `task.notify-on` and
`task.notify-off`. The question is sealed in personal mode (#141).

**The panel.** Each task shows its schedule and zone, thread, model, next and last run, and
a StatusLattice while it runs or after it answered, failed or was refused (a badge for a
skipped or interrupted run). Pause and Resume act at once; Delete becomes Undo for five
seconds, as for a thread. The panel refreshes every 10 seconds only while a run is in progress, since each refresh counts as use of the vault and would otherwise keep it from idle-locking.

**Notifications.** In the app, and in the browser only if you ask: no email or push
notification. Each run also shows in the activity tray (`docs/activity.md`); if you switch
on its browser notifications, a finished run whose bell is on raises one while the tab is
hidden, with the words "Scheduled /skill finished." and nothing more. With a task's bell on,
a run that posted a message counts as unseen; the shell polls `GET /api/tasks/notice`
every 30 seconds, shows the count on Ask in the bar and beside Tasks there, and a toast with a link
to the thread. Opening Customize · Tasks, or the toast's link, marks them seen. The notice
holds skill names and thread ids only, and answers zero while locked.
