# Replay data: the shared layer under the day replay

For Berk, and anyone building on #860. The day replay, its charts and cards, the 3D
animation and the ten-night view all read one typed data layer in
`packages/query-tools/replay/`. It decides what a value is and where it comes from, so
no screen has to. It sits beside `show_my_day` and the kiosk day
([kiosk-day.md](kiosk-day.md)) and changes neither.

Everything here is pure and free of I/O. Synthetic demonstrations only; no new device
integration.

## A replay day

`replayDaySchema` in `replay-day.ts`: one person's local day.

| Field                              | Meaning                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------- |
| `subject_ref`, `day`, `time_zone`  | The person, the local calendar day (`YYYY-MM-DD`) and its IANA time zone. |
| `origin`                           | `recorded` or `synthetic_demo`. A day is one or the other, never both.    |
| `notice`                           | `DEMO_NOTICE` on a synthetic day, word for word; null on a recording.     |
| `readings`, `events`, `narrations` | The items below. Each one repeats the person, day, zone and origin.       |

The parser refuses an item of another person, day, zone or origin, so a screen that
switches person or date cannot show the previous selection's values. Compare
selections with `replayKeyOf` or `belongsTo`, never by `subject_ref` alone.

The day is local, not UTC: it runs from local midnight to the next one, so a
daylight-saving day has 23 or 25 hours (`localDayBounds` in `local-time.ts`). Instants
are stored in UTC. Show a time with `localClock`, which gives the local `HH:MM` and the
offset: on the autumn change, 02:30 happens twice. An event or narration belongs to the
day when it overlaps it: one that ends exactly at the day's first midnight belongs to the
day before.

## Items

| Item      | Holds                                                                                                                                                                                      |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reading   | `heart_rate` in /min, `glucose` in mg/dL with its specimen (blood or sensor), `steps`, or a device's nightly `resting_heart_rate` (/min) and `hrv_rmssd` (ms); an instant; `interval_min`. |
| Event     | `sleep` or `activity` (walk, run) from a device; `meal` (breakfast, lunch, snack, dinner) or `tag` the person entered, and only entered.                                                   |
| Narration | What usually happens in a body, about heart rate, glucose, insulin or the body, with a focus on the twin.                                                                                  |

A reading is `available` with a value, or `missing` with `value: null` and a reason from
`MISSING_REASONS` (a sensor warming up, a ring off the finger). The reason is shown as it
is, so it is one of these short lines, never a provider's error text. A missing value is never filled in; the gap
stays a gap. `interval_min` is how much time one reading stands for, which decides what
can be computed from it (no one-minute recovery from 15-minute samples).

## Provenance

Every item says how we know it, and the parsers enforce what each allows:

| Provenance | Means                                      | Source names | Value          |
| ---------- | ------------------------------------------ | ------------ | -------------- |
| Measured   | A device recorded it.                      | the device   | yes            |
| Entered    | The person entered it, such as a meal tag. | the person   | yes, or none   |
| Derived    | Computed here from other items.            | TwinLLM      | yes, with rule |
| Narrated   | What usually happens in a body.            | TwinLLM      | never          |

A derived item names its `rule` (an id and a sentence) and the `evidence` ids it used;
nothing else may. Narration has no value field and no digit in its text, so it cannot
carry a hormone amount. Insulin is narrated only: no reading stream holds it.

A synthetic demonstration keeps these four labels, so it can show what a measured value
looks like, but `origin` and the day's `notice` say on every item that it is synthetic.

## Demo days

`demo-days.ts` builds deterministic synthetic days; no randomness, so the same call gives
the same day. `demoReplayDay(subject, day)` returns null for a person or day the demo
does not have, never a stand-in.

| Person               | Days                          | Shows                                                                                                                                                  |
| -------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `synthetic-replay-a` | 20–29 Oct 2026, Europe/Berlin | Ten distinct nights. 25 Oct is the autumn clock change (25 hours, 100 quarter-hours). One night elevated alone (24th), then two in a row (26th, 27th). |
|                      | 27 Oct, the reference day     | Evidence for all sixteen phases of #860; sensor glucose missing 10:00–10:45; a blood value the person entered; heart rate every minute 18:30–19:14.    |
|                      | 22 Oct                        | Nothing recorded.                                                                                                                                      |
|                      | 23 Oct                        | The ring stops syncing at 20:00: later heart rate is stale.                                                                                            |
|                      | 28 Oct                        | No glucose sensor worn, no steps or activity recorded: heart rate, nightly values, sleep and tags only.                                                |
|                      | 29 Sep–19 Oct                 | Nightly values, a night of sleep with stages, and steps (a run every third day): history for a personal baseline. No heart rate by day.                |
| `synthetic-replay-b` | 26–29 Oct 2026                | No history: no baseline can be formed.                                                                                                                 |

Heart rate, steps and sensor glucose come every 15 minutes; meals and "Winding down" are
tags the demo person entered.

## A value at a time, and the gaps

`at-time.ts` answers what a card or the 3D view shows at the cursor. `readingAt(day,
series, cursor)` gives one of:

| State         | Means                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `available`   | The last reading at or before the cursor, with its age in minutes.                                                          |
| `stale`       | That reading is older than 30 minutes or twice the time it stands for, whichever is longer. Show it as stale, with its age. |
| `unavailable` | No value, and `text` says why: missing (with the source's reason), not yet, not recorded that day, or not on this day.      |

A missing sample is never bridged with the value before it. Blood and sensor glucose are
asked for separately. `chartSeries` gives the runs of values to draw as lines and the
gaps between them (missing, or no readings), so a chart never joins across a gap.

## Shared playback transport

Mount [`ReplayProvider`](../features/digital-twin/replay/replay-provider.tsx) around the
Your Day replay surfaces, and unmount it when leaving Your Day. Pass the selected
`ReplayKey` (person, local date, time zone), including for missing or partial days.
The selection is independent of loading state: changing it replaces the clock at
local midnight, paused, and cancels the old clock before paint. The clock never
stops by itself: it plays straight through story phases and lab samples to the
end, unless paused. Keep loading, stream availability and rendering errors in the consuming surfaces.

Read `useReplaySnapshot()` for the shared cursor (`cursorMs`, UTC epoch milliseconds),
local-day bounds, playback status and speed. Use this same cursor for
clock labels, recorded events, `readingAt`, charts and anatomy targets. The end
bound is exclusive; the terminal cursor stays in the selected day. The separate
`useReplayActions()` hook exposes play, pause, replay from midnight, set speed,
seek to an instant, and step 15 elapsed minutes in either direction. Event jumps
use seek, which publishes immediately without starting or stopping playback.
Scrubber snapping, keyboard bindings and date navigation
belong to the controls or shell, not the transport.

Your Day chart definitions can supply a `glowCues(data)` list. Only added charts
contribute, and each cue describes a half-open interval (`startMs` to `endMs`),
a `#RRGGBB` color, an intensity from 0 to 1, and an optional Atlas system. A
system cue can also name organ `groups`: on an atlas with organ groups (HRA) it
then covers only those, while BodyParts3D, which has none, still covers the system.
Replay selects cues using the shared cursor; gaps and removing a chart clear its
glow. The Atlas draws a round halo behind the visible anatomy instead of
changing its materials: a soft core with a faint rim. For the whole body it is an oval that runs the
body's length, head to feet; for one system it is a circle around that system
(at least a small one, so the brain alone still reads). Different systems can glow at once. A
system's or organ's own halo shows within a whole-body one, however strong that
is. Otherwise, where multiple cues target the same anatomy, the strongest
intensity wins and chart order breaks ties. The Atlas crossfades cue changes, including when a chart is
removed or the replay is paused. Charts only supply cue data; they do not
animate the glow. Glow does not reveal hidden anatomy or move the camera.
While replay plays, the halo pulses and a ripple spreads from its centre each
beat; pausing freezes the pulse and eases the ripple out, and reduced motion
switches cues instantly and uses a steady glow with no ripple.

### Organ effects

Charts can also supply `organCues(data, context)`: effects drawn on the organs
themselves, on an atlas with organ groups (Your Day's male HRA). No chart lists
its own. `organEffectPlan` in
[`organ-effects.ts`](../features/digital-twin/day/charts/organ-effects.ts) works
them out from the chart's mapping (`organsForChart`: Anchor regions through
`region-anatomy.ts`, and `vitals.ts` for wearable measures), so a biomarker
chart added later gets them without new code. As with the glow, only picked
charts contribute: removing a chart removes its effects. The layout gathers them
into `ReplayProvider`'s `organCueLists`; `useReplayOrganCues()` gives those
under the cursor; the Atlas draws them
([`atlas-organ-effects.ts`](../features/digital-twin/anatomy/atlas-organ-effects.ts)).

| Effect               | What it shows                                                                                                           | Which charts                                                                                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ripple**           | One ring over the mapped organs at a lab sample's time. A lab is a reading at one moment; nothing moves in between.     | Every lab result with an organ                                                                                                                          |
| **Gauge**            | Contour lines on the organ: faint at the published range's limits (30 % and 70 % of its height), bright at the reading. | A marker with a range position for this person (`rangeChoice`, `placeValue`), not matched by the rules below. No position, no gauge.                    |
| **Sweep**            | A band passing down through an organ while it does its job with the marker, not how well.                               | Markers in `ORGAN_WORK` whose organ they map to: the liver making total protein and SHBG, the kidneys filtering sodium and potassium; SpO₂ in the lungs |
| **Vessel wavefront** | Crests along the vessel walls, from the liver (or back to it for HDL), or from the heart for SpO₂.                      | Markers mapped to the vessels: total cholesterol, HDL, triglycerides, Lp(a); and SpO₂                                                                   |

Left out on purpose: charts that already animate (vessel particles for glucose,
LDL and CRP; the heartbeat, breathing, HRV and sleep vitals); bones and muscles;
markers with no single body location or D12 (they light nothing); glands, which
map only to a whole system; and organs the atlas lacks (gonads on the male
atlas), which draw nothing rather than a neighbour. On BodyParts3D, which has no
organ groups, nothing draws.

In a range, the effects follow the range's visible cards, as its particles do:
each card's single-day chart (`rangeDayCharts`; a person's own measure by its
`measure`) gives the cues of every loaded day, on the range's one clock, and
removing a card removes them. A lab with organ effects is a range card like LDL
and CRP. The demo takes its synthetic panel every third day counted from 27
October, a few percent apart, so a range has several results.

Effects do not persist. A result's sweep, gauge or wavefront shows for an hour
of replay time from its time (`SHOW_MS`), then fades out; the chart's next
result, or the day's end, cuts it short. Over a range it shows for three hours
(`RANGE_SHOW_MS`): a range's clock runs a day in well under a minute (a week
about 43 seconds a day at Slow), so an hour would flash by in about two
seconds. A result from late the day before shows for what is left of its time. A ripple's cue lasts 30 minutes of replay, and its ring plays
once when the cursor reaches it, playing or seeking; two charts sampled together
ring once. Where two charts ask the same effect of the same organ, the first
picked wins. Sweeps and wavefronts move only while the replay plays. Brightness
never encodes a value: every sweep has one brightness and every wavefront
another, and only the gauge's line height shows a position. SpO₂'s sweep and
wave have their own, lower, one: at the others' the lungs, the largest organs
facing the view, burn out to white and lose their shape.
The caption says the reading in words. Each effect has one colour, never a warning
colour. Reduced motion freezes sweeps and waves and shows a steady soft light
in place of the ring. A caption at the top of the chart column, beside the view
(under it on a phone), says in words what each effect shows, and keeps the
place of the tallest caption its replay will show, so the cards below do not jump as its lines come and go. They still move when that place itself changes: in a range over 14 days, whose days load as the replay reaches them, and while the body is taken apart or its atlas loads, when no effect is drawn. For sodium and potassium it says the sweep shows the kidneys' role in
filtering them, not where they are, since both are held throughout the body. The demo's 27 October has a synthetic panel to try it, spread over
the day two or so markers at a time so the effects follow one another: a stool
sample at 07:10 (calprotectin), total cholesterol with the morning draw at
08:40, HDL and triglycerides at 10:15, ALT and AST at 11:30, GGT and total
protein at 13:20, sodium and potassium at 15:00, SHBG and PSA at 16:45, and
Lp(a) at 18:10. Every recorded day also has a synthetic SpO₂ spot check from a
demo wearable at 19:30 (96 to 98 %, `demoWearableObservations`), for the
lungs' sweep and the wavefront from the heart.

A card's header dot pulses while its chart's halo or organ effects show on
the Atlas, so an animation can be traced to the card that drives it: Total
protein's dot pulses for the hour its liver sweep shows, Sleep's while its
halo does. `useReplayAnimatingCharts` gives the charts whose glow or organ cues
hold at the cursor (the cues the Atlas draws, each kept with its chart), and
the kit's `CardPulse` tells a card's `CardDot` to pulse; in a range, a card
pulses for its single-day charts. Particles do not pulse a dot: they show for
as long as their chart is picked. While the replay is paused the dot keeps its
halo and holds still. Reduced motion rings the dot instead.

Ranges depend on who the person is. The page passes a `population`: the demo
person's age is on record, sex is not, so sex-specific ranges (ALT, GGT, HDL)
give no gauge in the demo; your own data passes none yet.

Last night's **Sleep** chart (the kit's stages and score cards) supplies glow
cues from the sleep event's stages, clipped to the replay day: core (light)
and deep sleep give whole-body halos (`#728EC7` and `#3550E0`), REM a
`#C49BFF` halo on the brain only (the nervous system, narrowed on HRA to the
brain's groups so the spinal cord does not pull the halo down the back), and
awake clears it. A sleep
interval without stage data gives no glow cues.

**Heart rate** and **glucose** (blood or sensor) give a halo that follows the
reading: `#D285CB` on the heart and `#DBB155` on the pancreas, the replay's
illustrative place for glucose. The halo is stronger for a larger number, on a
fixed display scale (`readingHaloIntensity`: 40 to 180 beats a minute, 0 to
300 mg/dL). The color never changes with the value, and the strength says
nothing about what is normal. Each reading holds until the next one, until it
is stale, or to the day's end; a missing reading leaves a gap with no halo.
Resting heart rate and HRV are one value a night, so they give none.

**Activity** is available under **Add biomarkers** when timed intensity
records are present; it is not among the charts a day opens on. Open the **27 Oct** demo and seek to **Light (09:10)**,
**Moderate (12:30)**, or **Vigorous (18:00)** to see the whole-body halo colors
`#94854B`, `#9C790F`, and `#F2B705`. The same renderer handles fades and pulses.
The [chart kit's interval timeline](../infrastructure/charts/kit/interval-timeline.tsx)
shows the current replay position and keeps overlapping intervals visible.
Use the buttons below the plot to jump to an interval; scroll the list when
there are more intervals than fit in the card. The lanes and the list share the
card's height, so a taller card draws taller lanes.

In a range, **Activity** is one bar a day: the minutes of light, moderate and
vigorous activity stacked bottom to top (overlapping records of one level count
once), with the replay's day at full strength and the levels named in each
bar's readout. A day without timed levels has no bar. As the range replay moves
through its days, the Atlas glows for each loaded day's activity, as on a
single day; picked Sleep, heart rate and glucose glow the same way. Only the
range's visible cards glow: removing a card stops its halo, as removing a chart
does on a single day.

A range card's bars pick a day, as the calendar does: a click or a tap on a
bar, or Enter or Space on the focused one, moves the replay to that day's
reading, where the day's value is one reading with a time (`RangeMetric.times`:
a lab's sample, a night's resting heart rate or HRV), and otherwise to the
day's start (a total or an average, such as steps or glucose). A week's bar (a
long range) moves it to the week's first day. Hover and the arrow keys still
only preview a bar in the readout. The kit's `Consistency` and `WeeklyBars`
take this as `onPick`.
The demo uses the same FHIR fields as connected personal replay:

| Source        | Timed record                                                                | Light / Moderate / Vigorous                            |
| ------------- | --------------------------------------------------------------------------- | ------------------------------------------------------ |
| Oura          | `workout` with `effectivePeriod` and the `oura-workout-intensity` extension | `easy` / `moderate` / `hard`                           |
| Google Health | `activity-level` with `effectivePeriod` and `valueCodeableConcept`          | `LIGHTLY_ACTIVE` / `MODERATELY_ACTIVE` / `VERY_ACTIVE` |

Sync Google Health again to fetch timed activity levels. Daily totals do not
give the chart timing. Sedentary, unknown, and unrecorded periods do not
generate Activity glow cues. If activity records overlap, both are shown in
the chart and the strongest active cue wins in the Atlas.

Default replay plays a day in five minutes, Fast in 45 seconds, both without
stopping. Speed only affects the historical cursor: the
anatomy should use the reading at that cursor, not the playback rate.

## The days `show_my_day` already reads

`replayDayFromDayReadings` turns the readings `show_my_day` builds into a replay day,
adding nothing. A tag becomes an event, and a meal only when it plainly names one
("Large dinner", not "Walk after lunch" or "Skipped breakfast"); no new logging is
needed. The only tags that arrive today are the mock day's story lines (the warehouse
sets none), so their source reads "Written for the illustrative day's story, not entered
by anyone". `moving` does not become an activity, since it does not say walk or run.

Every such day is a synthetic demonstration with the demo notice. `show_my_day` reads
synthetic people only, so none of their days is labelled `recorded`; that origin waits
for real recordings.

## Enough data first

A personal baseline (`baseline.ts`) is the median of the device's nightly value over the
28 days before the day, the day itself left out, from at least 7 nights (the floor the
wearable trends use). With fewer, the result is `insufficient` with the count and what is
needed, and there is no band. Only the same person's nights of the same origin count.

Recovery after a run (`recovery.ts`) is only as precise as the readings. The one-minute
drop needs a reading at the run's end and the next at most a minute later; from
15-minute readings the result says the readings are too coarse. "Back within the band"
(`recoveryWithinPerMin`, a placeholder) is an upper bound and carries the spacing it
was read at.

## Story phases

`storyPhases(day, { restingBaseline })` in `phases.ts` gives the stretches of heart
rate and glucose the evidence supports. A phase needs its evidence (a recorded sleep,
walk or run, a tag the person entered) and readings of its own stream inside it; between
phases nothing is said, and a day without that evidence has fewer phases.
`phaseGaps(day)` says why, per stream: no heart rate, no glucose (sensor or blood), no
steps, no sleep or no walk or run recorded, each with the phases it rules out, so a card
shows that state instead of guessing.

| Heart rate                    | Evidence                                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| Sleep                         | Recorded sleep before waking.                                                                      |
| Waking                        | The half hour after it.                                                                            |
| Resting                       | The hour after that, steps recorded and at most 300 per 15 minutes, no activity.                   |
| Walking, Running              | A walk or run the device recorded.                                                                 |
| Raised heart rate while still | Above the still threshold, under 50 steps per 15 minutes, no walk or run in it or the hour before. |
| Recovery                      | From a run's end until back within the band, or an hour.                                           |
| Winding down and sleep        | From a tag reading exactly "Winding down", or recorded sleep, to the day's end.                    |

| Glucose                  | Evidence                                                                     |
| ------------------------ | ---------------------------------------------------------------------------- |
| Overnight fasting        | Sleep before waking with no meal, up to the night's lowest glucose.          |
| Before waking (dawn)     | From that low to waking, a rise of 10 mg/dL or more with no meal.            |
| Breakfast, Snack, Dinner | 90 minutes after the person's meal tag, or until the next meal.              |
| Lunch and a walk         | A lunch tag with a recorded walk starting within the hour (otherwise Lunch). |
| Running                  | A recorded run.                                                              |
| Back to sleep            | From recorded evening sleep to the day's end.                                |

Glucose phases read the sensor series when there is one, else blood. Each phase is
derived and carries its rule, its evidence ids, a peak or low (derived, with the reading
it came from, never the value at the cursor) and, where it helps, a narration. Insulin is
narrated after a meal; the raised heart rate while still is narrated without a cause.

## Usual, Notable, Worth a look

Each phase carries a `status` with its words, its rule (`id`, `text`, `basis`), its
evidence and a one-sentence reason (`status-rules.ts`).

| Rule                               | Basis                 | Gives                                                                                                                         |
| ---------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `heart_rate_still_above`           | placeholder threshold | Worth a look: above 100 /min while still.                                                                                     |
| `heart_rate_activity_not_judged`   | demo only             | Usual: waking, walking, running and winding down are not judged by height.                                                    |
| `heart_rate_near_resting_baseline` | demo only             | Usual within 10 /min of the resting baseline, else Notable; no baseline, Not enough data.                                     |
| `heart_rate_recovery_within_hour`  | demo only             | Usual when back within the band within an hour, else Notable; Not enough data when heart rate was not read through that hour. |
| `glucose_past_threshold`           | placeholder threshold | Worth a look past 140 mg/dL (without diabetes) or outside 70–180 (with).                                                      |
| `glucose_meal_rise`                | demo only             | Notable for a rise of 30 mg/dL or more after a meal, else Usual.                                                              |

No rule is approved for recorded data yet (`APPROVED_FOR_RECORDED` is empty), so on a
recorded day every status is "Not classified", with that reason. Synthetic
demonstrations show every rule. Without enough data a status is "Not enough data", never
Usual, on any origin, since it judges nothing.

## Heart-rate zones

`zoneMinutes(day, person)` in `zones.ts` gives the minutes a day spent in each of four
zones, from heart rate as a share of an age-based maximum. The result is derived, with
its rule and the readings it used.

The maximum is an estimate, not measured: 208 − 0.7 × age (Tanaka, Monahan and Seals,
_J Am Coll Cardiol_ 2001;37:153–156). A person's real maximum can differ from it by a
wide margin. The bands are the ACSM position stand's shares of maximum heart rate
(Garber et al., _Med Sci Sports Exerc_ 2011;43:1334–1359, table 4), kept in
`HEART_RATE_ZONES`:

| Zone         | Share of the estimated maximum | ACSM name    |
| ------------ | ------------------------------ | ------------ |
| Light        | 57–63%                         | Light        |
| Moderate     | 64–76%                         | Moderate     |
| Intense      | 77–95%                         | Vigorous     |
| Very intense | 96% or more                    | Near-maximal |

Below 57% is no zone. Each heart-rate reading counts for the time it stands for, cut
short at the next reading and the day's end, so 15-minute and one-minute samples never
count a minute twice. A missing reading, or none, counts as no zone at all, and
`heart_rate_min` says how much of the day had a heart rate.

Age comes from the person's record (`demoPerson`: person A is 34, person B has no age).
Without an age the result is "unavailable: no age"; nothing is guessed. On the reference
day person A's run is intense.

## Ten nights

`nightSummaries(history, person, dates)` in `nights.ts` gives one summary per date, in
order, from that person's days of that origin only. A date the history does not hold is
"nothing recorded" and shows no value; it never borrows a neighbour's. Every summary
carries `notice`: `DEMO_NOTICE` on a demonstration, a date with no data included, and
null on a recording.

| Field                                           | Provenance | Notes                                                                                          |
| ----------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------- |
| `resting_heart_rate`, `hrv`                     | measured   | The device's nightly values, with source and time.                                             |
| `baselines`, `bands`                            | derived    | Band: median ± 1.4826 × MAD of the 28 nights before. Unavailable without 7 nights.             |
| `resting_delta`                                 | derived    | This night less the baseline median; unavailable without a baseline.                           |
| `steps`                                         | derived    | The sum of the steps recorded, and whether they cover at least 90% of the day.                 |
| `activity_minutes`                              | derived    | Minutes of each recorded walk and run; unavailable when no activity is recorded at all.        |
| `peak_heart_rate`, `lowest_night_heart_rate`    | derived    | With the reading they came from. `night` is the sleep before waking, for the strip.            |
| `availability`, `availability_text`, `coverage` | derived    | Complete, partial or none, said in words; coverage per stream over the day's quarter-hours.    |
| `status`, `sentence`                            | derived    | Under `resting_heart_rate_elevated_nights` (demo only); the sentence states numbers, no cause. |

A night 5 /min or more above the resting baseline is raised: alone it is Notable, the
second in a row or later Worth a look, otherwise Usual. Without a baseline it is Not
enough data. On the demo, 24 October is raised alone and 26–27 October in a row; person B
has no baseline on any night. Every evidence id names its day (`2026-10-27/night-resting-hr`),
the night's own reading as well as the baseline's, so ten nights never share one id.
