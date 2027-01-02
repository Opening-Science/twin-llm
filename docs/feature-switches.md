# Feature switches

One list of every feature a person can switch on or off, one place to store what they
changed, and one check on the server. Get started and Settings show 16 of the 33 switches.
The others, and what menus and search do with a feature that is off, follow in later steps,
one group at a time, so that a switch appears only once it really stops the work behind it.

## The list

`infrastructure/feature-switches.ts` holds 33 switches in six groups:

| Group             | Switches                                                                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Your health data  | Oura, WHOOP, Google Health, Apple Health, Body scans (BodyLoop), CT scans, Imported files, Genome                                                                                  |
| What chat may use | Your wearable readings, Twin notes, Medical guidelines, Research notes and stored papers, World disease figures, Synthetic cohort, Specialists, Skills, Suggested questions, Voice |
| Goes online       | PubMed, Ensembl, Usage statistics                                                                                                                                                  |
| Your Twin         | 3D body, Anatomy, Live vitals, Your Day and Twin Replay, Twin Recap, Street map in Twin Recap, Kiosk                                                                               |
| In the background | Scheduled tasks, Activity tray and notices                                                                                                                                         |
| Pages             | Dashboard, Search across chats, The Lab                                                                                                                                            |

World disease figures moves to "Goes online" on a server that would ask the remote IHME
server; see [Where the switches show](#where-the-switches-show).

Each switch has an id, a name, one plain line, a default and a note of where its choice is
kept. The file is pure, so the browser and the server read the same list.

## Where a choice is kept

Twelve choices already had a store, and they keep it. Ten switches only name those stores:

- **Knowledge sources** (`disabledSources`, `optedInSources`): Imported files, Genome, Your
  wearable readings, Medical guidelines, Research notes and stored papers, World disease
  figures, Synthetic cohort. A switch that covers two sources is on when both are on.
- **Live lookups** (`liveSources`): PubMed, Ensembl.
- **Twin notes loading** (`twinNotesOff`): Twin notes.

The other 23 switches are kept in one new column, `featureChoices` on the onboarding
profile (migration `20261228120000_feature_choices`). It holds only what a person changed,
as `<id>:on` or `<id>:off`. A switch nobody touched follows the list's default, which today
is "on" for all but Usage statistics: that one sends data out, so it waits for a yes. A
choice is kept even when it equals the default: it stays that person's choice if the
default changes later.

## The check

`featureAllowed(userId, id)` in `infrastructure/feature-switch-store.ts` reads the profile
once and answers whether a feature is on for that person. The first route to ask it is
`GET /api/chat/suggestions`, for "Suggested questions": off means an empty answer and no
read behind it. That route asks through `featureAllowedOnceRead`, which also answers off
when the choices cannot be read, because the questions are built from a read of the
person's own data. The three voice routes (`features/voice/`) ask for "Voice" the same way,
because a recording is the person's own speech: off means that the speech service is not
asked and no recording is read.

"Usage statistics" is asked before anything is sent (`infrastructure/usage-statistics.ts`),
and a switch that cannot be read counts as off:

- **On the server.** Every event ("prompt sent", "model answered" and one model call's
  counts) asks for the person it is about. Off means no event and no row in the disclosure
  ledger, because nothing left.
- **In the browser.** The root layout asks for whoever opens the page, and only where the
  server is set up for browser statistics. Off means the statistics client is never
  started. When a page learns of the change while it is open, it drops every event; the
  client asks for no feature flags, so nothing else is sent. Saving any switch of the new
  column refreshes the open page, so it learns at once; a second open tab learns of it when
  it is reloaded.

- **A server setting still wins.** A switch can narrow what the server allows, never widen
  it. In local-only mode PubMed, Ensembl and Usage statistics are off whatever was chosen,
  and the Mac app's server never offers the Lab.
- **A failed read.** When the choices cannot be read, health data, wearable readings, twin
  notes, World disease figures, everything in "Goes online" and the street map count as off. The rest follow their defaults.
- **Signed out.** A visitor without an account has chosen nothing and gets the defaults.

"Skills" covers the skills a person runs by name, ready-made or their own. Off means that
the `/` list and search show none and their own are not read for it, and that a request
that names a skill (a retry in an old chat, a scheduled task) is refused before anything
is read, with a sentence that says skills are off. A new scheduled task is refused the same
way, because every task runs a skill. Old answers stay readable, the built-in `/` commands
stay, and so do the specialists, whose built-in skills are part of them. Skills can still
be read and edited under Customize, and the form for a new task still lists them. This
switch is asked through `featureAllowedOnceRead` too, so one that cannot be read counts as
off: a person's own skill is text they wrote, and it goes to the model.

"Specialists" covers the named specialists, every agent but General
(`features/agents/specialists-switch.ts`). Off means:

- **Lists.** The mode picker, Get started's first question and the form for a new task list
  Auto and the models. The Specialists mode is gone, and Compare offers models only.
- **Auto stays.** It answers as General, with the chat's own tools, on Auto's own model. A
  new chat therefore still starts with one answer.
- **A turn that names a specialist** (a retry in an old chat, a page left open, a scheduled
  task) is refused before anything is read, with a sentence that names the specialist. A
  new task for one is refused the same way. Asking an old "Auto → Sleep" answer again is
  refused too, because its heading stays: General never answers under another name. A new
  question in that chat goes to Auto, and so to General.
- **Sentences.** The empty chat, the modes and Compare promise no specialist, and the line
  under a new answer reads "Auto answered as General on Qwen3 4B." The screen no longer knows
  which model an old specialist's answer ran on, so it leaves the model out and does not
  say whether the images were seen.
- **What stays.** Old answers, the pages under Customize (Agents says at the top that the
  specialists are off), and the skills typed with `/`, which have their own switch.
  `/compact` still drafts a note of a specialist's thread: it uses the model that
  answered, not the specialist.

It is asked through `featureAllowed`, so a switch that cannot be read follows its default:
General has every chat tool and a specialist only some of them. All a specialist has of its
own is its literature, which is published papers. The chat reads the switch each time its
page is opened. A tab that was already open still lists the specialists until it is
reloaded, and a turn that names one there is refused.

The specialists' skills run only on models from Ollama. On a server with another provider
there is none to switch, so the row reads Unavailable, as Voice does where it is not set
up. A stored "off" then changes nothing.

### CT scans

The scans on the Scans page are example scans from open data: other people's, never the
person's own. While "CT scans" is off (`features/scan-viewer/scans-switch.ts`):

- **The page** reads no scan folder. It says that CT scans are off and points to Settings.
- **The files** (`GET /api/scans/<id>/<file>`) answer 403 with
  `{"reason":"switched-off","source":"ct-scans"}` and nothing is read, also for a file the
  browser already holds. A tab that was open keeps the slice it shows, and says that CT
  scans are switched off at the next one.
- **The Body page** reads no scan folder either and leaves Slices out of its switch.
- **The menu and search** leave Scans out.

The scans stay on this machine, so switching on brings them back. A switch that cannot be
read counts as off. The CT view on Your Twin is not part of this: it is a model of the
body, under "Anatomy".

## Where the switches show

Get started ("Choose your features") and Settings draw the same groups from this list,
through `infrastructure/feature-switch-view.ts` and one component,
`infrastructure/feature-groups.tsx`. A group opens in place and says how many of its
features are on. Every switch has its name and one plain line; a lookup also says who
receives what and what is never sent.

- **Only switches that stop work are shown.** Today those are the ten that name an older
  store and six of the new column, in three groups: "Your health data" (CT scans, Imported
  files, Genome), "What chat may use" (Your wearable readings, Twin notes, Medical
  guidelines, Research notes and stored papers, World disease figures, Synthetic cohort,
  Specialists, Skills, Suggested questions, Voice) and "Goes online" (PubMed, Ensembl,
  Usage statistics). A switch kept in the new column joins them in the step that makes its
  feature ask the list (`ASKED_CHOICES`).
- **Turning on the riskier way asks first.** Imported files, Genome, PubMed, Ensembl and
  Usage statistics ask in words before they turn on. Turning anything off needs no question.
- **A switch over two sources.** On screen it shows on while either source is on, with
  "Partly on" when only one is, so "off" always means that nothing is read. (In code,
  `featureOn` counts it as on only when both are, so a gate holds back.) Turning it off
  turns both off; turning it on turns both on. A source this server cannot use is neither
  counted nor changed.
- **Usage statistics starts off**, like everything under "Goes online": on a server that is
  set up for it, nothing is sent about someone who never chose. Its row names what PostHog
  receives and what is never sent.
- **What this server cannot use.** Settings shows the row as Unavailable with the reason.
  Voice needs `VOICE_SIDECAR_URL` and Usage statistics needs `NEXT_PUBLIC_POSTHOG_KEY`
  (`servicesSetUp` in `infrastructure/env.ts`); neither service is asked for this.
  Get started leaves it out and says, in one line, that more will show once set up.
- **World disease figures follow the chat.** The switch can be used whenever chat would use
  the figures: when they are imported on this machine, or, in synthetic mode only, when a
  remote server is set up (`infrastructure/gbd-source.ts`). Imported figures always win. It
  starts off everywhere. Where chat would ask the remote server, the switch sits under
  "Goes online", says what the server receives and asks first, as PubMed does. That yes is
  stored on its own (`gbd-online` beside `gbd` in `optedInSources`): someone who turned the
  figures on while they were imported here finds the switch off, and is asked, once a
  server would be asked instead. Until then chat has no tool that could ask it. Turning the
  switch off takes back both.
- **An open tab does not undo Settings.** Get started sends what it last knew of the switches
  with every save, and only what changed on that page is written
  (`features/onboarding/onboarding-save.ts`). Each changed choice gets its audit row first.

## Saving

`saveFeatureChoices` writes the audit row first (`settings.set`, setting
`feature-switches`, the same `<id>:on` and `<id>:off` entries) and then the column. If the
audit row cannot be written, nothing is stored. A switch held by one of the older stores is
saved by that store's own action and never written to the new column. Settings sends one
switch and its new value (`changeFeatureChoice`), which is put on top of what is stored
then; if that cannot be read, nothing is saved. Get started saves its
switches with its other answers, with one audit row for each store that changed.

## What does not change

The prompt text, tool descriptions, tool order, built-in specialists and skill files are
not touched by any switch, so the evaluation reads exactly what it read before.
