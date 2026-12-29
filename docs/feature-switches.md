# Feature switches

One list of every feature a person can switch on or off, one place to store what they
changed, and one check on the server. This page describes the foundation only: no page
shows these switches yet, and one route asks the check so far. Get started, Settings, the
menus, search and each feature's own routes follow in later steps, one group at a time, so
that a switch appears only once it really stops the work behind it.

## The list

`infrastructure/feature-switches.ts` holds 33 switches in six groups:

| Group             | Switches                                                                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Your health data  | Oura, WHOOP, Google Health, Apple Health, Body scans (BodyLoop), CT scans, Imported files, Genome                                                                                  |
| What chat may use | Your wearable readings, Twin notes, Medical guidelines, Research notes and stored papers, World disease figures, Synthetic cohort, Specialists, Skills, Suggested questions, Voice |
| Goes online       | PubMed, Ensembl, Usage statistics, Street map in Twin Recap                                                                                                                        |
| Your Twin         | 3D body, Anatomy, Live vitals, Your Day and Twin Replay, Twin Recap, Kiosk                                                                                                         |
| In the background | Scheduled tasks, Activity tray and notices                                                                                                                                         |
| Pages             | Dashboard, Search across chats, The Lab                                                                                                                                            |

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
is "on" for all 23, so nothing changes for anyone until a later step reads the list. A
choice is kept even when it equals the default: it stays that person's choice if the
default changes later.

## The check

`featureAllowed(userId, id)` in `infrastructure/feature-switch-store.ts` reads the profile
once and answers whether a feature is on for that person. The first route to ask it is
`GET /api/chat/suggestions`, for "Suggested questions": off means an empty answer and no
read behind it. That route asks through `featureAllowedOnceRead`, which also answers off
when the choices cannot be read, because the questions are built from a read of the
person's own data.

- **A server setting still wins.** A switch can narrow what the server allows, never widen
  it. In local-only mode PubMed, Ensembl and Usage statistics are off whatever was chosen,
  and the Mac app's server never offers the Lab.
- **A failed read.** When the choices cannot be read, health data, wearable readings, twin
  notes and everything in "Goes online" count as off. The rest follow their defaults.
- **Signed out.** A visitor without an account has chosen nothing and gets the defaults.

## Saving

`saveFeatureChoices` writes the audit row first (`settings.set`, setting
`feature-switches`, the same `<id>:on` and `<id>:off` entries) and then the column. If the
audit row cannot be written, nothing is stored. A switch held by one of the older stores is
saved by that store's own action and never written to the new column.

## What does not change

The prompt text, tool descriptions, tool order, built-in specialists and skill files are
not touched by any switch, so the evaluation reads exactly what it read before.
