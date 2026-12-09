# Reference anatomy layers

The Digital Twin header has the page title, with its actions at the end of the line, or below the title when space is limited. On **Your Twin**, **Twin Recap** is followed by **Twin Replay**, which opens **Your Day**. On Your Day, the date picker and **Add biomarkers** take their place, followed by **Close replay**, which returns to Your Twin. On narrow screens, Close replay stays beside the title and the date tools move to a second row, so the header has the same height on both views. On the narrowest screens, Close replay shows only its icon. The header stays mounted while each view's content loads.

The Body twin viewer can slide from the BodyLoop scan into stacked reference anatomy: **Scan → Muscle → Skeleton → Organs**. The anatomy is a donor atlas fitted to the scan's height and hips. It is not the scanned person's anatomy, and the viewer says so next to the slider.

**Your Twin** (`/digital-twin`) and **Your Day** (`/digital-twin/your-day`) share a workspace. The body stays on the left on wide screens and at the top on narrow screens. In Your Twin, the scan picker, overlays, and anatomy tools are available in a scrollable **3D viewer controls** panel beside the body, or below it on narrow screens. In Your Day, charts take that space, with the replay clock and timeline underneath. The replay panel fades in without animating its height. Once the replay UI finishes appearing and the HuBMAP Human Reference Atlas is ready at the Organs stop, the scan holds for another 120 ms before the atlas fades in. **Play** switches to the original BodyParts3D atlas for the illustrative vessel particles. The selectable organ view returns when replay pauses or finishes. If the atlas is unavailable, the original body remains visible with an explanation. Select **Close replay** to return to the scan and its previous camera. With reduced motion enabled, the workspace switches without the extra pause or fading.

On **Your Day**, the 3D viewer and the replay stay in view while you scroll. Side by side, the viewer fills the left column and sticks below the top of the page; on narrow screens it becomes a compact strip pinned under the page's top edge. The replay is a bar pinned to the bottom of the page on every screen size. Side by side, the viewer and the panel beside it (the day's charts, or a range's cards) fit above the bar, and only that panel scrolls. The Replay Clock and play and speed controls sit above the timeline; the current event, legend (on wider screens), and credits sit below it. Both views reserve the same space for the replay when sizing the viewer, so even on shorter screens the frame does not resize when you open or close the replay or change the date range. Left-drag to rotate, right-drag to pan, and scroll to zoom. On touchscreens, drag with one finger to rotate, drag with two fingers to pan, or pinch to zoom.

The date picker has two modes, built with React DayPicker. **Day** keeps the arrows to step one day; select the displayed date to open the compact, Monday-first calendar. **Range** offers presets (the last 7, 10, 30, 90 or 365 days, ending on the day shown or on the last day of the range shown) or a custom range: pick the first day, then the last, and **Apply**. A range covers up to 365 days, both ends included. The month arrows slide the calendar left for the next month and right for the previous month, unless reduced motion is enabled.

In a range, the replay plays the whole range as one timeline, from midnight of the first day to the end of the last. The clock shows the date and time, the axis shows dates, and each day's sleep and activity appear on the track; the pause at each story card belongs to the single-day replay only. A range plays each day in about 30 seconds (5 seconds on Fast), at least 5 minutes in all and at most 15 minutes, and an arrow key on the timeline moves further the longer the range. The 3D effects follow the readings of the day under the replay cursor. The side panel shows which days have readings, then a card per measure across the range, with the day under the replay cursor highlighted; there is no separate focused day and no day chart grid in a range. As on a single day, **Add biomarkers** picks any number of measures from those the range has (sleep score, resting heart rate, HRV, heart rate, steps, glucose, LDL and CRP for the demo; each imported or synced measure for your own data), and the × on a card removes it. The measures picked also choose the 3D particles, as a single day's charts do: glucose, LDL and CRP among them show on the body as the replay plays, and over a range a lab's last result holds until the next one. A demo range opens on sleep score, resting heart rate, steps, sensor glucose, LDL and CRP, and a range of your own data on your four most often measured measures; your picks carry over to the next range where it has the same measures. Each card shows one value per day: a daily total for steps, the night's reading for resting heart rate and HRV, a lab's result for LDL and CRP, otherwise the day's average. The demo has a synthetic morning LDL and CRP result (08:40) on every recorded day: LDL drifts up slowly, and CRP sits low with a mild rise in mid-October and a sharper one on the reference day (27 October, LDL 132 mg/dL and CRP 9 mg/L, the day the demo's heart rate is raised). Pick a day on the calendar to move the replay to the start of that day. Up to two months show a bar a day; longer ranges show a bar a week. The range's cards are all the same height, with each chart at the foot of its card so charts line up across a row; past about a month, the calendar scrolls inside its card. Each day's replay readings load as the replay reaches the day (every day at once for ranges of up to 14 days), so a range is never read in one go. The URL holds only calendar dates (`date`, or `start` and `end`), so Back, Forward, reload and shared links restore the view; a malformed or longer range shows one day with a note instead. For your own data, the range summary reads imported readings in pages up to 100,000 rows per range and folds them into one value per measure per day (a daily total for steps and intervals, the latest value for daily records, otherwise the day's average). Synced wearables contribute only their latest sync. Each range summary read writes one `personal.read.day-range` audit row with its row count, and each day the replay loads writes the usual `personal.read.day-replay` row. The old **Your 10-Days** address (`/digital-twin/your-10-days`) redirects to the matching range. Both views use the same vault gate. Moving between them keeps the chosen person in memory, without storing personal IDs in the URL or browser storage.

Your Twin and Your Day use one viewport with the same position and size at each screen width. When charts sit beside the viewer, extra rows scroll inside the chart panel without moving the viewer. When charts stack below the viewer, the page scrolls normally. The space for the replay timeline beneath the workspace opens when entering Your Day and closes when returning to Your Twin. On return, the Body twin controls and details fade in without moving the viewport. Reduced motion skips these animations. Replay loading is scoped to the replay content, and changing a personal replay date uses in-app navigation rather than reloading the document.

On **Your Twin**, the loading placeholder uses the same dimensions as the 3D viewport, including while **Self** waits for its scan list. The canvas stays hidden until the body model is ready; a failed model load is reported in the same space.

The demo shows recent sleep and wearable summaries in the workspace. **Twin Recap** opens the demo story from the Your Twin header. In Your Day, sleep stages and score lead the demo chart grid; the same grid stacks below the body on narrow screens.

When opening **Your Day** from a loaded scan, replay fits the reference atlas to that scan and starts with its perspective camera, including the orbit angle, zoom, and pan. The replay camera is independent, so focusing a chart does not change the view saved in **Your Twin**. A direct visit, a missing scan, or a rejected fit uses the atlas's usual full-body view. Matching the camera does not make the reference anatomy or its silhouette identical to the scan.

On **Your Twin**, the **Sources** panel sits below the viewer in the same position as the replay timeline on **Your Day**. The clock button, **Go to Your Day**, opens the daily replay. The calendar button, **See the last 10 days**, opens Your Day on a range of the last ten days. On narrow screens the buttons stack.

On **Your Day**, the atlas viewport keeps a dark background in light mode. When side by side, the viewer gets one quarter of the available width and the chart area gets three quarters, excluding the gap. The canvas fills the viewer card inside its padding, leaving room below it for any readings or notes. Chart rows use the same gap as the viewer and chart area. Six charts can fill two rows of three when the chart area is wide enough. On narrower screens, the grid uses fewer columns, and the viewer stacks above it when there is no room to sit beside it.

Choose **Show anatomy** on a chart mapped to a bone to reveal the skeleton. Clearing that selection returns to the organ view. The [biomarker mapping guide](biomarkers.md#anchor-region--twin-atlas-region-anatomyts) describes how charts are linked to atlas parts.

Select an organ in the atlas or use **Show anatomy** on a mapped chart. The organ stays highlighted while the chart area shows every mapped chart with a reading on the selected day, including charts not on the dashboard. Hovering over an organ changes the cursor to a pointing hand and gives it a temporary highlight. With nothing selected, the overlay at the bottom of the viewer shows the hovered organ's name. Once selected, the name appears only in the viewer overlay alongside **Clear selection**, which restores the dashboard without changing its charts. If there are no readings, the chart area shows one empty message. To select with the keyboard, focus the atlas and press Enter or Space to pick the organ at the center.

The default organ view shows the fuller BodyParts3D vessel network in place of the shorter HRA vessels. The two reference models are scaled by stature and aligned at the heart; the original HRA heart remains selectable separately from the vessels. This is illustrative reference anatomy, not a reconstruction of a person's circulation. Animated vessel particles appear only during playback. The replay atlas prepares in the background; if you press Play before it is ready, the organ view stays visible until it can switch. Both atlases stay loaded while you play and pause.

Your Day chart cards show titles, axes, values, and provenance without explanatory sentences. The explanations remain available to screen readers, including in the scrollable chart panel.
The info button sits at the right of chart headers, just before the remove button when both are present. Open it to see the data source label, what it means, and any source details. The replay still labels demo data separately: a simulated device reading can be marked **Measured**.
The replay distinguishes readings that have not appeared yet from days with no data. Heart rate shows the range reached by the replay clock; the hourly bars and their readouts show how that range changed.

All cards in the desktop grid share a fixed height at a given window size. Shorter windows use smaller cards so at least two complete rows fit when there are enough charts. Extra rows scroll within the chart panel; on very short windows the page can also scroll to keep the replay controls reachable.
The Sleep Stages plot expands to fill its card body while keeping the stage labels, time axis, and interactive readout visible.
Summary cards emphasize the main reading. Resting heart rate and HRV center last night's reading and the smaller usual value together in the card body. Summaries with a reference range show it below the main reading. Timestamped observations keep their time axis.

The Replay Clock uses a 20 px time readout at the default text size.

The replay legend stays in place as the active event changes. It sits beside the active-event summary on wide layouts and below it on narrow layouts.

Daily replay opens the 27 October 2026 synthetic fixture in its local time zone and labels it as demo data. Play and Replay advance from midnight without an opening hold. Slow playback still holds at later story phases; Fast skips those holds. A single segmented track shows sleep, activity, and workouts, with heart and glucose markers below. Drag the playhead, press the seek bar's arrow keys to move 15 elapsed minutes, or select a marker or the active event summary to jump to its start. Pointer seeks snap near event starts and still allow times in between. Active event icons overlap from the left edge of a fixed-width space beside the time. The foremost icon sets the time colour; when no event is active, a neutral clock icon takes its place. Screen readers can still read each active event label. Dates outside the demo range show an empty state; personal recordings are not loaded.

The biomarker plots use the same synthetic demo fixtures, local-day timeline, and cursor as the Replay Clock, including on daylight-saving days. Heart rate and sensor glucose use lines with gaps; step counts use bars spanning their collection intervals; blood glucose observations use unconnected dots at their recorded times. Nightly resting heart rate and HRV display a summary for the selected date, without an intraday axis. Click or tap a plot to seek, or use the shared seek bar with the keyboard. The cursor dot follows a plotted line and disappears over gaps; the numeric readout shows recorded samples, not interpolated values. The replay section labels demo data; the cards retain source, timestamp, and gap details as screen-reader text.

The shared chart unit registry defines display units, numeric conversions, and axis formatting. It does not merge measurement identities or convert between mass and molar concentrations. Each observation's source declares whether it is a sample, a discrete reading, an interval, or a daily or nightly summary. Without timing metadata the plot uses unconnected dots; without a conversion rule it keeps the original numeric unit.

Day Replay follows the system's `DATA_MODE` setting. Synthetic mode uses demo fixtures, including an example ferritin draw on October 27. Personal mode requires an unlocked vault and reads numeric lab and wearable imports for the selected date and numeric observations from the latest stored Oura, WHOOP, and Google Health syncs. It never substitutes demo values or starts a provider sync. Date-only records appear as summaries, precise observations as dots, and supported step intervals as bars. Oura's daily activity and readiness records, which carry a full timestamp at the wearer's local midnight, also appear as summaries on the wearer's own date. Personal replay uses the browser's time zone. The browser stores it in the `twinllm-your-day-zone` cookie, not the URL, so the zone stays out of history, server logs and shared links: a first-party session cookie (no expiry), SameSite=Lax, limited to `/digital-twin/your-day`, and `Secure` over https. The server reads it only after the vault gate and has the browser replace any value that is not an IANA time zone with UTC; the URL keeps only the date.

To add a synthetic lab reading to Your Day, follow the ferritin example in [the demo fixtures](../features/digital-twin/day/data/your-day-replay-demo.ts). Synthetic is the day's origin; the observation still describes how the value was obtained (for example, measured). Synced wearable values are measured except for Oura scores, which are derived. Imported values retain their stored value and unit and are labeled imported because storage does not record how they were obtained. [Charts and the biomarker picker](../features/digital-twin/day/charts/) are separate from [the replay clock and timeline](../features/digital-twin/day/replay/).

Use **Add biomarkers**, to the right of the date picker, to browse the Anchor lab catalogue and the full wearable measurement registry together by body system. A wearable measurement with an exact LOINC and unit match shares its Anchor entry; unit spellings of the same unit, such as `ug/L` and `ng/mL`, count as a match. Personal readings that match a wearable measurement or an Anchor biomarker appear under that entry and its body system, with one entry per source so differing devices stay visible. When a connector sends its own code beside a shared LOINC code, the connector code names the statistic: WHOOP's recovery resting heart rate links to **Resting heart rate**, while its cycle average stays separate from **Heart rate**. [vendor-measures.ts](../features/digital-twin/day/charts/vendor-measures.ts) lists the Oura, WHOOP, and Google Health codes linked to a measurement, following the export importers' mappings; other connector codes appear as their own entries. Selectable charts come from the available time series across the replay days, so a chart stays selected when a particular date has no readings. Sensor glucose and blood glucose are replay-only entries and stay separate from Anchor's fasting serum/plasma glucose. Sleep intervals are listed separately from sleep duration and appear on the timeline rather than as a chart. Entries without a replay series are listed but not selectable; use the card's **Info** button to see why.

Changing the category or search returns the results to page one. The dialog shows up to nine equal-height cards per page, with numbered, first, previous, next, and last controls when there are multiple pages. The picker starts with the visible charts checked and keeps any number of selections across pages and filters; a day opens on up to six charts. **Apply selection** updates the grid, while **Cancel**, Escape, or the close button discards the draft. Chart cards animate in and out unless reduced motion is enabled. Changing the selection or removing a card does not reset replay. Saved panels and anatomy replay effects are separate work.

The biomarker picker opens and closes with a short fade and scale. On open, focus goes to the search field and highlights its border rather than the dialog. Using the pagination controls slides and fades in the next set of cards without moving the controls. Both animations are skipped when the system's reduced-motion preference is enabled.

The [picker dialog](../features/digital-twin/day/charts/your-day-chart-picker.tsx) owns draft selection, filters, and page transitions; its [child components](../features/digital-twin/day/charts/picker/) render the search and category controls, biomarker cards, and pagination.

The picker fills the viewport height with a top and bottom margin, even when a search returns few or no matches. The results area scrolls independently, with pagination pinned above the footer actions.

## Atlases

| Atlas       | File                 | Donor                           | Licence     | Bytes      | SHA-256                                                            |
| ----------- | -------------------- | ------------------------------- | ----------- | ---------- | ------------------------------------------------------------------ |
| BodyParts3D | `bodyparts3d.ao.glb` | TARO (adult male voxel phantom) | CC BY 4.0 ⚠ | 10,333,316 | `a65116b5ac9e33f37794e0f364bbf1375e29af3212a458caace107a983274855` |
| HuBMAP HRA  | `hra.ao.glb`         | Visible Human Female            | CC BY 4.0   | 15,388,344 | `37468cf1180b0367a698d40eefd962df0b12a53c1ce74a29d8b70a8af5dc0eb1` |
| HuBMAP HRA  | `hra-m.ao.glb`       | Visible Human Male              | CC BY 4.0   | 8,489,716  | `5d820f289a529ef6ee6d2a1158c867d33f25dceaf269eebbbcd46f85b602addc` |

- The files are open-twin-xr's built assets, served from `https://opentwin.opening.science/models/` (Last-Modified 18 Aug 2026). open-twin-xr merged the source meshes per system and layer, simplified them, compressed them with meshopt and baked ambient occlusion into `COLOR_0`. TwinLLM positions them; it does not change the bytes.
- ⚠ BodyParts3D: DBCLS relicensed it from CC BY-SA 2.1 JP to CC BY 4.0 on 2025-02-27. Written confirmation from DBCLS is still pending (open-twin-xr decision D2). Under either reading redistribution with attribution is allowed; the worst case is share-alike on the model file, never on this code.
- The HRA source release behind the HRA files is not recorded upstream.
- Credits are shown in the viewer whenever an atlas is loading or visible, with the licence link and a note on the changes. The pins live in `packages/anatomy/manifest.ts`.

## Atlas and body sex

- BodyParts3D (TARO) and HRA male have male donors; HRA female (`hra.ao.glb`, Visible Human Female) is the only female set. There is no female BodyParts3D.
- The atlas follows the body's sex where it is known. A Demo body's sex follows the stored sex (`subjects.sex`, #135) of the synthetic person whose labs it shows, unless a body is picked by hand; the person select shows that sex. A female body gets HRA female; a male body keeps a male atlas (BodyParts3D by default). A BodyLoop scan carries no sex, so its atlas is chosen in the picker (`features/digital-twin/anatomy/atlas-sex.ts`).
- An atlas picked by hand stays until the body changes. When the donor and the body differ, the Anatomy panel says so: "Male reference anatomy shown on a female body…", or, where HRA female is not installed, "Male reference anatomy shown: the female atlas is not available here." Nothing is shown silently.
- To add the female set on a machine without it: `bun run anatomy:fetch --atlas hra-f` (15,388,344 bytes, CC BY 4.0, pinned above). HRA female has almost no muscle and a partial skeleton (no skull, ribs, arms or hands), so the Muscle stop shows little on a female body.

## Install

```bash
bun run anatomy:fetch
```

The script downloads each file with a size cap, checks its pinned SHA-256 and only then writes it (`.partial`, then rename). A mismatch writes nothing. Files land in `ANATOMY_DATA_DIR` (default `data/anatomy/`, gitignored). With no flags it fetches every atlas, both demo bodies, both rigged demo bodies and the anatomy effects (the glucose particles). `bun run anatomy:fetch --check` reports without downloading; `--atlas <id>` fetches one atlas (`bodyparts3d`, `hra-f`, `hra-m`), `--demo <id>` one demo body and `--rigged <id>` one rigged demo body (`anny-adult-m`, `anny-adult-f`); `--skip-rigged` leaves the rigged bodies out.

Without these files the Digital Twin page says "Reference anatomy is not available here.", "Could not load the demo body." or "Vessel particles are not installed here." and names no command; the API responses (`/api/anatomy/...`) still name `bun run anatomy:fetch`.

To bump a pin: download the new file, record its bytes and SHA-256 in `packages/anatomy/manifest.ts`, re-measure the frame facts below, and update this table.

## Routes

- `GET /api/anatomy/status`: `{ atlases: [{ id, installed }] }`, `no-store`. Installed means present at exactly the pinned size.
- `GET /api/anatomy/demo/:bodyId`: a demo body GLB, same caching, ETag and 404 rules as the atlas route.
- `GET /api/anatomy/fitted/:fittedId` (`<body>.<atlas>`, e.g. `anny-adult-f.hra-f`): an atlas refitted to a rigged demo body in Blender, same rules, its own pins (see "Fitted atlas in the viewer"). The status also lists `fittedAtlases: [{ id, installed }]` and `fittedAtlasOn`.
- `GET /api/anatomy/atlas/:atlasId`: the GLB. With `?v=<first 16 hex of the SHA-256>` it is `public, max-age=31536000, immutable`; otherwise `public, max-age=0, must-revalidate`. ETag is the SHA-256; a matching `If-None-Match` returns 304. A missing or partial file is a JSON 404 that says how to install it. Unknown ids are 404 and never reach the file system.

Atlases are public CC BY files from a closed list, not personal data, so the routes need no audit row. They are not served from `public/`, which Next serves with `max-age=0`.

## Illustrative vessel particles

`AnatomyLayers` accepts one typed `visualization` configuration (or `null`).
Each variant keeps its settings and callbacks in its own `model`.
`anatomy/atlas-visualization.tsx` owns atlas/pose compatibility, anatomy-focus
policy and renderer selection. Add future visualization variants there instead
of adding effect-specific props to `AnatomyLayers`; controls remain outside the
renderer. Effects share the atlas placement and unmount when deselected or
unsupported, releasing their resources and restoring animation state.

Open **Live vitals** in the view toolbar to choose **HR** or **Glucose levels**.
These modes are mutually exclusive; pressing the selected option turns it off.
The **Vessel particles** slider appears only under **Glucose levels** and controls
0–180 particles (initially 90). Glucose mode selects **Organs** depth; leave
**Cardiovascular** enabled to see the particles. They are
illustrative particles, not measured glucose particles or blood velocity; no clinical
mapping is applied. HR uses the existing recorded readings by default. Its temporary
25–230 bpm slider changes animation only, not the recorded value; reset returns to
the recorded rate, or an explicitly illustrative 70 bpm if none exists. The
override is scoped to the current subject and Demo person and is not saved. Night
playback takes priority (including gaps) and disables the slider while open; the
override resumes afterwards. Both views work without an HR reading.

In HR and glucose modes, other organ systems become translucent (12% opacity), vessels use
17% opacity, and the tagged heart structures remain more opaque (90%). The heart
mask uses the same BodyParts3D anatomy IDs as picking and heartbeat animation,
not the cardiovascular mesh's whole-body bounds. Organs blend without their shared
depth prepass so translucent lungs do not hide the heart. Layer, system and depth
visibility still apply. Selecting either mode selects **Organs** depth. HRA uses its
separate heart mesh; on a fitted BodyParts3D atlas, which does not use the tagged
heart mask, the entire cardiovascular system remains at 90% rather than hiding the
heart. Leaving both modes restores the normal opacity and depth
passes; zero density hides particles but keeps the glucose-mode anatomy appearance.

- The particle-only companion is not committed. `bun run anatomy:fetch` installs it
  in `ANATOMY_DATA_DIR` (default `data/anatomy/glucose-particles/`), checked against
  its pin in `packages/anatomy/effects.ts`. It is served separately through
  `GET /api/anatomy/effects/glucose-particles?v=000834e73f4b008e`, with the atlas
  routes' caching and missing-file rules: without the file the route answers a
  JSON 404 naming `bun run anatomy:fetch`, and the slider is disabled with a plain
  not-installed line instead of an error. No second anatomy is loaded.
- Its 12-second `GlucoseFlow` clip repeats at fixed 1x. Density only toggles ranked
  node visibility and does not restart or retime the clip.
- Particles are drawn at the size in the pinned GLB, the size the handoff's
  vessel-wall clearance check was run at; the app does not rescale them.
- The companion is a sibling of the atlas under the same fit/placement group,
  not a child of a vessel mesh. It follows depth and cardiovascular visibility,
  freezes for reduced motion, and suspends while off screen or the tab is hidden.
- Only the original standing BodyParts3D atlas is supported. HRA, Blender-fitted
  atlases and body motion explicitly disable the control and detach the effect.
  The baked paths do not deform with heartbeat-driven vessel expansion.
- The renderer and density controller (`glucose-particles.tsx`, `glucose-flow.ts`)
  accept density as an input; the temporary `glucose-control.tsx` slider owns no
  animation logic. Future application state can replace the slider without
  changing the asset or playback controller. GPU and mixer resources are released
  when the effect is detached, retried or the viewer unmounts.

Asset contract, scope, attribution and authoring limitations:
[particle handoff](glucose-particles.md).
The derivative retains the BodyParts3D attribution and licence caveat above.

## Frames and fit

Measured on the pinned files (2026-10-13):

- Every atlas is +Y up, faces +Z (BodyParts3D first metatarsal z=+0.160 in front of the calcaneus z=+0.065; HRA eyes in front of the brain) and has +X on the subject's left (all "left …" structures at x>0; HRA liver and gallbladder at x<0). BodyParts3D stands with feet at y=0 and is 1.700 m tall; HRA is centred on the origin (1.658 m female, 1.824 m male).
- The BodyLoop scan is metres, +Z up, faces −Y, +X the subject's left, floor at z=0.
- `Rx(+90°)` maps the atlas frame onto the scan frame with no mirror (`packages/anatomy/fit.ts`).
- Fit: one uniform scale from height (the scan's measured `body.height` when present and within 0.85–1.02 of its box height, else the box, which includes hair), feet on the scan's floor, hips aligned horizontally. Scan hips are the midpoint of the `LeftUpLeg` and `RightUpLeg` joints of the scan's skeleton. Atlas hips: BodyParts3D midpoint of the left and right hip-bone centroids (x=0, z=0.0715); HRA pelvis node centre (female x=−0.009, z=−0.091; male x=0.005, z=−0.032). Without hip joints the fit centres the two bounding boxes instead (the atlas box takes its height from the whole atlas and its x/z from the parts that are kept, so the hidden placenta does not pull it forward), and the note under the slider changes to say so.
- Scan 28's upper arms hang about 15° from vertical; BodyParts3D's about 10°. Limb pose is not matched, and the copy says pose and organ positions are typical, not measured.
- Demo stance: the fit never bends the atlas, and the donors stand narrower or wider than ANNY. So the rigged demo body is posed instead: each hip turns inward by `DEMO_STANCE[body][atlas]` (`packages/anatomy/stance.ts`) and each ankle back by the same angle, so the sole stays flat, with the lowest foot kept on the floor. The angle follows the atlas shown; a scan and the static fallback body are not posed, and for the static body the note under the slider leaves the stance out. `BodyMotion` puts the body in its stance when nothing plays and adds the stance to every clip's angles (walk, run, idle, dance, video, cycle, sleep), so a clip starts and ends at the stance. The fits use the bind-pose box, taken once at load (`prepareDemoBody`), so the stance and clip frames do not move them. Measured on the pinned files (their SHA-256 values are kept in `DEMO_STANCE_MEASURED_ON`, and a test fails when a pin changes, so the angles are measured again) with `ankleCentres` (scan frame, the mean x of points 4–7 % of height above the floor, per side): body skin against the atlas's skeleton and vessels. Offset is how far the body's ankle stands outside the atlas's, per side.

| Body   | Atlas       | Angle | Ankles apart, before → after (atlas) | Offset L / R before | Offset L / R after |
| ------ | ----------- | ----- | ------------------------------------ | ------------------- | ------------------ |
| Male   | BodyParts3D | 9.1°  | 44.5 → 14.9 cm (15.3)                | 14.6 / 14.6 cm      | −0.2 / −0.2 cm     |
| Male   | HRA male    | 0.3°  | 44.5 → 43.5 cm (43.4)                | 0.5 / 0.5 cm        | 0.1 / 0.0 cm       |
| Male   | HRA female  | 3.6°  | 44.5 → 32.8 cm (33.0)                | 5.8 / 5.7 cm        | −0.1 / −0.1 cm     |
| Female | HRA female  | 1.6°  | 35.0 → 30.2 cm (30.5)                | 2.3 / 2.2 cm        | −0.1 / −0.2 cm     |
| Female | BodyParts3D | 7.1°  | 35.0 → 14.0 cm (14.2)                | 10.5 / 10.4 cm      | 0.0 / −0.1 cm      |
| Female | HRA male    | −1.8° | 35.0 → 40.3 cm (40.2)                | −2.6 / −2.6 cm      | 0.1 / 0.1 cm       |

- HRA has no bones below its knee meshes and no vessels below the upper thigh, so its ankle is the lower end of its tibia and fibula. The hands already line up with BodyParts3D side to side (wrist joint against the lunate, within 0.2 cm), so the shoulders are not posed; HRA has no arm bones.

## Layers

| Depth | Scan  | Muscle | Skeleton           | Organs |
| ----- | ----- | ------ | ------------------ | ------ |
| 0     | solid | –      | –                  | –      |
| 1     | glass | solid  | solid (fills gaps) | –      |
| 2     | glass | glass  | solid              | –      |
| 3     | glass | –      | glass              | solid  |

- BodyParts3D nodes are classified by `extras.system` / `extras.layer` (bone and connective tissue count as skeleton). HRA nodes are classified by their organ-group key with a port of open-twin-xr's `hraGroups.ts` (MIT, `third_party/open-twin-xr/LICENSE`); the full-term placenta and the liver's duplicate Couinaud segments are hidden (HRA male spells one of them `left_superiomedial_segment`; it is hidden too).
- The atlas skin is dropped: the scan is the envelope.
- "Glass" is a Fresnel fade: faces turned towards the camera go nearly transparent, the silhouette stays. Nothing is dithered. A glass atlas layer draws twice, after the opaque layers: first its meshes to depth only (`depth-prepass.ts`), then its colour, alpha-blended at the real alpha with depth test LessEqual and no depth writes, so each pixel shows only that layer's front-most surface. Glass layers draw inside out (organs, skeleton, muscle), each pre-pass right before its colour, and the scan's glass last. From fade 0.9 an atlas layer is rim-only: a sharper rim (exponent 3), so the faded muscle at Skeleton and the faded skeleton at Organs show as outlines. The scan uses plain alpha blending.
- Per-layer toggles only hide; the slider alone decides solid versus glass. Organ-system chips filter the organ layer by system.
- `prefers-reduced-motion` makes depth changes instant.

## Highlight

- Each kept part remembers its HRA organ-group key (normalised, e.g. `liver`), the tagged node's name and its `ontologyid` extra. An HRA mesh whose structure is the `-` placeholder (renal calyces, vas deferens, urethra, hyoid) gets a group key from its own node name (`VH_F_minor_calyx_R_c` → `minorcalyx`, "Minor calyx"), so every kept mesh can be picked, listed and lit; `selectable-parts.test.ts` checks this on the installed atlases. BodyParts3D parts have no group key unless their system is unknown.
- A highlight is `{ kind: "groups", ids }` (HRA group keys) or `{ kind: "system", ids }`. `partsFor` in `packages/anatomy/highlight.ts` resolves it; a system lights every layer it has, muscle and bone included.
- BodyParts3D is one mesh per system, so it can only light whole systems; the picker says so. Switching atlas clears a highlight picked here, since group keys belong to one atlas; a Biomarkers row's highlight is lit again on the new atlas.
- The highlight lights the part a calm blue (not a warning colour) with a small glow; the baked AO still shades it. The part takes the blue's hue and chroma in OKLCH and keeps some of its own lightness, so a pale part such as the brain reads blue, not the lavender grey an RGB mix gave. A glow alone clipped to white on pale bone. It is a uniform change (no recompile), restored exactly on clear, and fades with its layer. It never reveals a hidden layer or system and never moves the depth. When a toggle hides every lit part, the picker says "Highlighted parts are hidden by a toggle."
- Group names in the picker come from the HRA keys themselves (`#VHFSmallIntestine` → "Small intestine"), not a hand table. Left and right are dropped as whole words, whatever their case, a two-word name that starts with the tissue reads organ first (`#VHMDuctsLiver` and `#VHFLiverDucts` are both "Liver ducts"), and groups with the same name are one option. Glands (thyroid, parathyroid, pituitary, adrenal) and marrow are not in either HRA atlas, so they cannot be picked.
- Rows of the body panel's Biomarkers tab drive the same highlight through `packages/biomarkers/marker-highlight.ts`: HRA lights the row's organ groups, BodyParts3D their systems (see `docs/biomarkers.md`). The highlight remembers which row set it, so the row stays pressed until another highlight replaces it, and an atlas switch lights the same row on the new atlas. The picker then shows that row as its own option ("From biomarker: Gamma-GT (GGT)", "From vital: Heart rate"), so a highlight spanning several groups does not read as None.

## Focus from chat

A `twin.body` view in the chat (`docs/chat-platform.md`, #48) starts the viewer
on a focus from `packages/anatomy/twin-focus.ts`: one of the nine systems or one
of heart, lung, brain, liver, kidney, pancreas and blood vessels. `focusHighlights`
gives what it lights per atlas kind (HRA the organ's groups or the whole system,
BodyParts3D the system), set like a Biomarkers-tab row ("From chat: Liver"), so an
atlas switch lights it again. The brain lights two groups, `allenbrain` (the whole
brain) and `brain`, which on both HRA atlases is the optic chiasm alone.
`focusDepth` starts the depth at organs, at muscle for the musculoskeletal system
and at the scan for the skin; after that the viewer is the person's. A tap on a
part in the chat's viewers reports its group and system, and `focusOfPick` turns
that into the organ (or its system) the next turn's UI context names.

## Environment

- **Enter environment** in the view toolbar opens the viewer full screen (Fullscreen API on the viewer container). Where the browser has no element full screen (iPhone Safari) or refuses, the same container covers the window as a fixed overlay and the page behind it stops scrolling. The same button reads **Exit environment** inside; Escape also exits, except inside a text field such as the panel search (in real full screen the browser handles Escape itself, text field or not). Focus returns to the button. Tab cycles inside the environment, also after a drag on the canvas, and the research-use line stays visible in the bar. Unmounting the viewer while open closes the environment.
- The canvas and the toolbar are not remounted on the way in or out: they stay the same elements and only change class, so there is still one WebGL context. The rail is rebuilt, and the body panel keeps its tab and search.
- The world is a sky dome and a ground disc (24 m), both unlit shaders in `features/digital-twin/environment/`. The existing floor pool is the contact shadow. The fog is a fade inside those two shaders, not `scene.fog`, so the body, its layers and the depth slider look exactly as they do inline and no material recompiles. The world switches only colours and intensities, never the number of lights. The sky and ground skip tone mapping on purpose, so their hex colours show as written instead of shifting under ACES.
- Presets: **Studio** is a seamless floor that follows the site theme, with the inline viewer's lights. **Outdoors, abstract** adds a faint 1 m ground grid, and its sky and light follow the device's local time by default (re-read once a minute, never sent anywhere). With "Follow local time" off it stays at midday. The key light keeps its front-top direction at every hour, so the body stays readable at night. The bar says "An abstract space, not a real place."
- Anatomy and Details float over the canvas as collapsible panels: open on entry from 1024 px up, closed below. Inline they are one side panel instead (#458): its tabs are Anatomy, then a scan's Properties, Markers and Measurements, then Biomarkers (the Demo has Anatomy and Biomarkers), as `Tabs` (Radix: tablist, tab and tabpanel, `aria-selected` and `aria-controls`, arrow keys). Anatomy, when offered, is the default tab. From 1024 px it sits beside the view with the view's height (`--twin-view-height`, shared with the canvas); below, it comes after the live lines, the day-motion bar and the night playback, and grows with its content up to that height. Only the active tab's panel scrolls: the tabs and the search stay put, and nothing else on the page scrolls inside itself. A marker on the info card switches it to Biomarkers.
- The panels fold under their titles: here Scene, Anatomy and Details, and inline and here View controls (the toolbar), the "What moves" box of live-vitals and motion lines, a scan's overlays and the page's Sources list. It is one shared component, `infrastructure/ui-kit/collapsible-panel.tsx`, styled by `.collapsible-panel` in `globals.css`; the title is a button with `aria-expanded`, so Tab, Enter and Space work. Each panel's choice is kept per viewer in this browser's localStorage (`twinllm.panel.*`; with storage blocked it holds for the page view only). Inside the environment Scene, Anatomy and Details still open by screen size on entry, as above.
- **Walking**: inline and here, while the pointer is over the 3D view or the view has focus (Tab to it), with no click first, W A S D or the arrow keys move the camera and the orbit target together along the ground at 1.4 m/s, so the view keeps its angle. The keys are heard on the window, so they do not depend on where focus was left. Keys typed into a field or a widget that uses them (the panel search, selects, the depth slider, tabs) never walk, nor do keys with Ctrl, Alt or ⌘; with the pointer elsewhere and focus outside the view the keys are the page's (`walkKeyApplies` in `walk.ts`). In the environment a right-drag or two-finger drag pans along the ground instead of the screen plane. The target stays within 8 m of the body; Reset view brings it back. Walking draws only while a key is held.
- **Picking**: a tap (under 6 px of travel and 500 ms, one finger) raycasts only the meshes that draw, nearest first. The first solid surface wins, so at the organ stop a click looks through the glass outline and skeleton to the organ behind; with only glass under the pointer it takes the nearest visible part, then the body outline. A drag, pan or pinch never picks. With the 3D view focused, Enter or Space picks what is in the middle of the canvas (the orbit target), so walking aims a keyboard pick. The choice uses the eased depth the frame loop draws with. Picking works inline too.
- A picked part lights through the same highlight as the picker: its HRA organ group, or its whole system on BodyParts3D, and the picker shows it as "Picked: Liver". A pick of the body outline or a tap on nothing clears a highlight that a pick set; a highlight from the picker or a Biomarkers row stays. After an HRA pick, BodyParts3D lights the part's whole system.
- **Info card**: beside the picked point on desktop (it follows the camera, flips left at the right edge), docked at the bottom below 640 px in the environment; inline it sits over the canvas beside the point. It shows the name, system, layer and the part's ontology id, says the part comes from a donor atlas, and lists the Anchor biomarkers whose Biomarkers-tab row would light this part (G2's rules read backwards). A marker there selects its row and opens Details. For an organ in the biomarker-to-organ map (`docs/biomarkers.md`) with a positioned value, one line names the marker furthest from its published range. On the HRA female atlas the liver links 10 markers; the heart and brain link none, since no Anchor region maps to them. The body outline's card points to the depth slider. Switching atlas, body or entering or leaving the environment closes the card, and so does hiding its part (a layer or system toggle, or the slider moved past its layer). Escape closes an open card before it closes the environment; × or Escape hands focus back to the 3D view. The card sits beside the 3D view, not inside its `role="application"`, so screen readers read it as text. In the lower half of the canvas it rises above the point, placed with its measured height, so it is never cut off at the bottom.
- Out of scope here: WPP processes on the card (G5), photo-real worlds (G6).

## Live vitals

- **Heartbeat:** with Anatomical beat off (below), the heart group (HRA) swells by up to 2% about its own centre with a short beat curve and a soft warm glow, at the measured heart rate. BodyParts3D has the heart inside one cardiovascular mesh, so the whole system glows, more softly (0.2 instead of 0.5), and does not swell; a line says so.
- **Anatomical beat (heart chambers, #53):** with "Anatomical beat" on (the default; formerly "Heart chambers", using the same remembered browser preference), the HRA heart beats in two phases instead of swelling: the region where the atria sit contracts, then the ventricles' region 160 ms later (`AV_DELAY_S`; textbook PR intervals are 120 to 200 ms, the value is illustrative). Contractions last about 0.11 s (atria) and 0.32 s (ventricles) at a 1 s beat interval and shorten with the square root of the interval. The ventricular curve spends 30% of its duration contracting and 70% relaxing, with smooth transitions. Each region pulls its vertices up to 3% (atria) or 5% (ventricles) towards its own centre. Anatomical beat uses geometry motion only on both atlases, with no pulse-linked glow; lighting and selection highlights stay steady. These are illustrative visual amplitudes, not measured cardiac function. To compare with the original pulse, use HRA at Organs depth, enable Live vitals, then toggle Anatomical beat. Pure timing in `features/digital-twin/live/heart-cycle.ts` (beat clock → contraction per region), geometry in `heart-deform.ts`, both tested.
  - **No chamber meshes.** Neither installed atlas has a mesh per chamber: HRA female has one `#VHFHeartV1.1` mesh and HRA male one `#VHMHeart` mesh (one primitive each, 21,910 and 24,521 vertices), and BodyParts3D merges the heart into its whole cardiovascular mesh. So the HRA heart mesh is split by position: along a textbook base-to-apex axis in the atlas frame (left, down and forward), the base third is the atrial region, the apex half the ventricular one, blended between. The regions are approximate, and the line beside the view says so. Real chambers need an atlas with a separate mesh per chamber.
  - **BodyParts3D experiment.** Anatomical beat is also available on BodyParts3D, using the same toggle and remembered preference. Although merged into one mesh, the pinned asset retains a per-vertex `_structure` attribute indexing the scene's `structures` metadata. The FMA IDs of its 22 cardiac structures distinguish walls, cavities, myocardium and valves from vessels (including coronary veins). Only those heart vertices contract, by at most 4% towards their combined centre. Vessels stay still. `vascular-pulse.ts` precomputes the displacements, updates only the heart position ranges during animation, and restores the original position attribute and bounds on stop. Missing or invalid anatomy tags explicitly warn and show a glow-only fallback, never guessed regions. These amplitudes and timing are illustrative, not measured physiology. HRA keeps its existing two-region beat. Turn Anatomical beat off to restore the original geometry and glow-only behavior. Reduced motion still disables animation.
  - **Select to zoom.** Clicking the heart (or using Enter/Space to pick it at the centre of the focused canvas) frames it over 650 ms, preserving the viewing angle and pausing auto-rotation. HRA's Heart highlight selection also frames it. BodyParts3D uses the same anatomy-ID mask as the animation: only heart triangles trigger the zoom and only heart vertices define the bounds, not the surrounding vessels. Its card reads "Heart"; highlighting still applies to the merged cardiovascular mesh. Dragging, walking, manual zoom or another pick interrupts the transition. Closing the selected-organ card (Close or Escape within the card) replaces any in-progress zoom with an **850 ms eased return** to the normal full-body view and returns keyboard focus to the canvas. Reset view uses the same animation. The return follows an outward arc when viewed from behind instead of cutting through the body; rotation stays paused. Reduced motion makes both transitions immediate.
  - **Beat times.** A synthetic person's beats come from `packages/rhythm-sim`, planned exactly as the `rhythm_irregularity` tool plans a recording (`recordingConfigFor`, recording 1, 120 s, on the day of the heart rate shown): sinus rhythm with beat-to-beat variation and the odd premature beat, or paroxysmal AF when the person's record lists atrial fibrillation (SNOMED CT 49436004) on that day. The cohort values route answers that with the same condition read as the tool (`rhythm: { day, afOnDay }`, in the same audit row). The intervals are played relative to the simulated sinus interval, so the heart rate shown sets the speed and the simulator the variation; AF playback starts at the episode. In AF the atria do not contract: they quiver at a fifth of a contraction, 6 times a second, and the ventricles beat irregularly. Before a premature ventricular beat there is no atrial beat. A person's own wearable data has a rate but no beat times, so the beats are regular, and a line says so.
  - A new rate (another person, night playback) eases in with a 1.5 s time constant, so the cycle speeds up or slows down smoothly. While the chambers beat, the deformed heart draws from a float copy of its positions, rewritten each frame; turning it off, switching atlas or unmounting puts the atlas's own attribute back.
- **Breathing:** the HRA lungs swell by up to 2.5% with a slow cosine at the measured respiratory rate. BodyParts3D's respiratory mesh includes the nose and airways, so scaling it about the chest would move the nose; it glows softly instead (0.15), like the cardiovascular case, and a line says so. Without a rate there is no breathing.
- **HRV glow:** a steady soft blue glow on the brain (HRA) or the nervous system (BodyParts3D) when HRV is below this person's usual level (rule in `docs/biomarkers.md`).
- The glow is added on top of the highlight in `layer-material.ts` (emissive colour and intensity, no recompile) and both restore exactly in either order. Scaling sets the mesh's matrix by hand while it moves and restores its own transform after.
- Lines under the canvas (bottom left in the environment) say "Illustrative, not a physiological simulation." (while the heart chambers beat, "Illustrative simulation, not a physiological model." instead, with a line on the chamber regions and one on where the beat times come from) and which value drives what, that it is the last reading and how old it is, and from whom, only while something moves or glows. They sit beside the 3D view, not inside its `role="application"`. Below 640 px in the environment they stack above a bottom-docked pick card instead of overlapping it.
- **When:** on by default inside the environment; off in the inline viewer until HR is selected in "Live vitals"; always off with reduced motion. Without a recorded heart rate, HR uses an illustrative 70 bpm by default. The heart and lungs are in the organ layer, so nothing moves before the organ stop.
- **Frames:** `frameloop="demand"` stays. While a moving part is drawn, a timer asks for about 30 fps (the auto-rotate pacing), and about 60 fps while the heart chambers beat, since an atrial contraction lasts about 0.1 s; off screen, in a hidden tab, or once nothing moving is drawn, it stops asking. Measured on the demo body (HRA female, organs, dev build, headless Chrome on an RTX 2080 Ti, 2026-10-30): 60.0 draws a second over 10 s, frame interval p50 16.7 ms and p99 16.8 ms, about 1 ms of main-thread work per frame. Integrated graphics will differ; the deformation itself is one pass over about 22,000 vertices.

## Performance

- The atlas is fetched the first time someone moves past the scan, never on a plain page view. The meshopt decoder ships with three.js and is imported on demand.
- Triangles: BodyParts3D 2.61 M (2.51 M without skin, muscle alone 1.04 M), HRA female 4.03 M, HRA male 2.06 M. At most three atlas layers draw at once; faded layers are not drawn.
- The canvas renders on demand: with auto-rotate paused and nothing moving, no frames are drawn. In **Your Twin**, the viewer starts still; select **Rotate** under **View controls** to start auto-rotation. Auto-rotation draws at about 30 fps and stops drawing while the canvas is off screen.
- The environment keeps `frameloop="demand"`: sky and ground draw only with the body, and the outdoor clock asks for one frame when its minute changes the look. The inline viewer does not read the clock at all.
- BodyLoop scan textures (8192² JPEG with a nearest-filter sampler) are downscaled to 4096² at load, or 2048² when the browser reports less than 8 GB of memory, and sampled linearly with mipmaps and up to 8× anisotropy. As RGBA8 that is 256 MiB per texture before (no mipmaps) and about 85 MiB after (21 MiB at 2048²). The resize runs before the scan joins the scene, so the 8K image is never uploaded.
- On an 8 GB MacBook Air the canvas lost its WebGL context once while two copies of the viewer were open. A likely contributor: the viewer probed WebGL availability with a new context on every render, and browsers drop the oldest context past their limit. The probe now runs once and releases its context. If a context is still lost, the viewer says "The 3D view stopped: the browser lost its graphics context." and offers a reload instead of going blank; a normal unmount no longer triggers that message.

## Demo bodies

The Body twin subject picker always offers **Demo (synthetic)** next to the BodyLoop subjects, with a male or female body. It works with no BodyLoop connection, no subjects and no scans, and it is what 3D and UX work is developed and screenshotted against. The viewer says "Synthetic demo body, not a person." and shows the ANNY credit whenever the demo is selected.

| Body         | File                                | Bytes   | SHA-256                                                            | Height  |
| ------------ | ----------------------------------- | ------- | ------------------------------------------------------------------ | ------- |
| ANNY adult m | `anny-adult-m.pose-bodyparts3d.glb` | 108,908 | `c1723196c2075a7cfb26e4ca6311119c098e031d88ba5c2ba05b5f40cfe9de2b` | 1.914 m |
| ANNY adult f | `anny-adult-f.pose-bodyparts3d.glb` | 110,004 | `72947c1fdcfc8df272f511989d587f04a2fd2d9a3a35d675a3e8bc0aaf75e190` | 1.772 m |

- Served from `https://opentwin.opening.science/models/` (Last-Modified 18 Aug 2026). open-twin-xr bakes ANNY (NAVER LABS Europe) to static geometry posed to match BodyParts3D; no scan of any person was used. Licence: Apache-2.0 (code) over CC0-1.0 (shape assets derived from MakeHuman); cite arXiv:2511.03589. The pins live in `packages/anatomy/demo-bodies.ts`.
- Measured on the pinned files (2026-10-15, decoded with three's meshopt decoder): one mesh, 13,718 vertices, 27,420 triangles, `POSITION` and `COLOR_0` only (no normals, no material, no skeleton), `EXT_meshopt_compression` and `KHR_mesh_quantization` required. Metres, +Y up, feet at y=0, faces +Z (nose at z=+0.137 m / +0.170 m, toes in front of heels). Left and right cannot be told apart from the geometry; the mesh is symmetric to within 7 mm, so a mirror would not show.
- The demo body is the envelope, like a scan: normals are computed at load, the material is made matte like a scan's, and it is wrapped in the same `Rx(+90°)` as the atlases to reach the scan frame. The glass fade and `fitAtlasToScan` then run unchanged. The fit always uses the bounding-box anchor (the static body has no skeleton, and the rigged body's ANNY joint names are not the scan's hip joints), and the note under the slider says the hips are not aligned and that the demo body is posed to the atlas's stance (see "Frames and fit").
- The atlas follows the demo body's sex (see "Atlas and body sex").

### Rigged demo bodies

```bash
bun run anatomy:fetch --rigged anny-adult-m   # the normal route: download from the release (plain bun run anatomy:fetch fetches both)
bun run anatomy:bake-rigged                   # fallback: bake locally (needs uv); --demo <id> for one, --check to report
```

The rigged bodies are assets of this repository's [`anatomy-rigged-v1`](https://github.com/Opening-Science/twin-llm/releases/tag/anatomy-rigged-v1) release. `anatomy:fetch` downloads them on every platform with no Python, follows GitHub's redirect only to `github.com`, `release-assets.githubusercontent.com` or `objects.githubusercontent.com` over https, and installs a file only when its bytes and SHA-256 match the pin in `packages/anatomy/rigged-bodies.ts`. `bun run setup:local` downloads them when one is missing and bakes them only when the download fails and uv is on PATH. Until they are installed, the motion clips are disabled and say that whoever runs TwinLLM here can install the body.

- The release files are the output of the bake below on Linux x86_64 (2026-10-26). The bake reproduces them byte for byte there.
- Bake: needs [uv](https://docs.astral.sh/uv/). `scripts/anatomy/bake-anny-rigged.py` runs with `uv run --script` against `scripts/anatomy/bake-anny-rigged.py.lock` (anny 0.6.2 and every transitive dependency pinned; about 7 s per body once the environment is cached). torch 2.14.1 comes from the PyTorch CPU index on Linux and Windows (`2.14.1+cpu`, no CUDA libraries) and from PyPI on macOS, which has no CPU-index wheels; PyPI's only macOS wheel is Apple Silicon, macOS 14 or later. uv does not accept `required-environments` in a script's metadata, so `scripts/anatomy/bake-lock.test.ts` checks that the universal lock has a Python 3.12 wheel for every package on macOS arm64, Linux x86_64 and aarch64, and Windows x86_64. After changing the script's dependencies, run `uv lock --script scripts/anatomy/bake-anny-rigged.py`.
- The bake writes to a scratch file; `scripts/anatomy/bake-rigged.ts` installs it into `data/anatomy/` only when its bytes match the pin, and otherwise prints the SHA-256 it got and writes nothing.
- Same bytes across machines: rounding hides most float differences but not all. The pinned files hold 39 vertices with a position of `-0.0` and a few `-0.0` bone translations and quaternion parts: midline values whose sign is float noise and can come out `+0.0` on another CPU or BLAS, and a renormalised quaternion can differ in its last bit. Neither changes the body, but either changes the bytes, so a bake on macOS may not match the pin. When it does not, `bake-rigged` also compares a content digest (`scripts/anatomy/rigged-content-digest.ts`: positions, joints, weights, triangles and skeleton on their rounding grids as integers, so the sign of zero and the last bits drop out) with the pinned `contentSha256`, and says whether the body itself differs or only its encoding; either way it writes nothing and points to `anatomy:fetch`. A trial bake with those values made sign-free and every step after the rounding done in fixed-order IEEE arithmetic gave other bytes (`c730a8d4…` and `a7259702…`) with the same content digests as the pins, which is the evidence that the digest separates encoding from content. Making the bake itself platform-independent would change the pinned bytes and needs a new release.
- The static bodies are ANNY at gender 0 (male) or 1 (female), age 2/3 ("young"), every other phenotype 0.5: those reproduce their heights exactly (1.914 m, 1.772 m). The bake uses the same values and keeps ANNY's own 104-bone skeleton (`rig="anny"`) and skin weights (the four strongest per vertex). Bind pose: ANNY's rest pose with the upper arms lowered 30° (10° from vertical) and the forearms hanging 15° in front of the upper arm. The static files' exact pose could not be recovered (their vertex order differs from ANNY's), so the limbs differ a little; the fit uses the box either way.
- Plain glTF 2.0, no extensions: 13,718 vertices, 27,420 triangles, `POSITION`, `JOINTS_0`, `WEIGHTS_0` (normalised bytes summing to 255), one skin, no normals and no `COLOR_0` (so no baked shading). Atlas frame like the static bodies. Positions are rounded to 10 µm and joint transforms to 1e-6 before writing, so the bytes do not depend on the last bits of float maths.

| Body         | File                      | Bytes   | SHA-256                                                            |
| ------------ | ------------------------- | ------- | ------------------------------------------------------------------ |
| ANNY adult m | `anny-adult-m.rigged.glb` | 464,852 | `16d101090af7719069cd78d0a091d7d9c4975bc45df44201f23761ea89553589` |
| ANNY adult f | `anny-adult-f.rigged.glb` | 464,816 | `9032bfeb29ba4be8aeb0eb38a81e72c5dd5420a38005913d907c83c4f87fdbe1` |

Content digests (`contentSha256`): male `5231a8dbb70cb5ca679cfc963fba8407f829b6c8f73093f52b0c5a5b452f859c`, female `808a7ffa5afe7d900359c3fc6dd8b3e90a396d7e883ec58ab8e581b2a19f0b28`.

To publish a new set (a maintainer, after bumping the pins; the files must be the ones the pins name):

```bash
gh release create anatomy-rigged-v2 data/anatomy/anny-adult-m.rigged.glb data/anatomy/anny-adult-f.rigged.glb \
  --repo Opening-Science/twin-llm --title "Rigged ANNY demo bodies v2" \
  --notes "ANNY demo bodies with skeleton and skin weights for Walk, Idle and Dance, baked by scripts/anatomy/bake-anny-rigged.py (pins in packages/anatomy/rigged-bodies.ts). ANNY by NAVER LABS Europe / NAVER Corporation: Apache-2.0 code over CC0 shape assets derived from MakeHuman, arXiv:2511.03589. No scan of any person was used."
```

and set `RIGGED_RELEASE_TAG` to the new tag.

- `GET /api/anatomy/status` also lists `riggedBodies: [{ id, installed }]`; `GET /api/anatomy/rigged/:bodyId` serves them under the same caching rules as the demo route. The viewer waits for the status before loading a demo body, then loads the rigged one when installed and the static one otherwise, so it never loads twice. The credit then says the body was baked with its skeleton by this repository.

## Motion

- **Walk**, **Run**, **Idle** and **Dance loop** sit in the toolbar's Show group after Live vitals, and **Dance (video)** after them when a clip made from a video is installed on this machine (below). One clip plays at a time; pressing the playing one stops it. Each blends in and out over 0.4 s and starts at its beginning. While the dance loop plays a small Tempo select (90, 110 or 128 BPM) follows the buttons; a new tempo carries on from the beat reached.
- The computed clips are pure functions of time in `features/digital-twin/motion/gait.ts` and `motion/dance.ts`, with no motion-capture data. Walk: about 105 steps a minute, 1.3 m strides (both parameters), smooth curves shaped like textbook sagittal gait (hip 28° flexion at heel strike to 12° extension, knee up to 58° in swing, a short ankle push-off, arm swing opposite the leg, pelvis rotation and list, trunk counter-rotation). The ankle is shaped so the sole never points more than 35° below level (it dorsiflexes up to 20° in swing to hold that); without it the trailing foot pointed about 63° down at toe off. Idle: 12 breaths a minute in the chest and shoulders and a slow sway. The line beside the view says the walk is generic and not this person's gait.
- Run: about 170 steps a minute, toe off at 38% of the cycle, hip from 12° extension to 44° flexion late in swing, knee about 40° in loading and 100° in swing, a push-off of about 20°, the elbows bent about 90° with a wider arm swing, about 9° of forward lean from the hips and the head kept level. In the two flight phases (from one foot's toe off to the other's strike) the body rises up to 5 cm: a pose's `pelvisLift` lifts it after the lowest foot is put on the floor. Up to toe off the sole points at most 50° down; in mid swing, with the foot behind and off the ground, it reaches about 62°.
- Dance loop: a 40-count phrase of five 8-count moves, looping: step-touch with arm swing, side sway with alternating arm raise, hip roll, twist and point, bounce with claps. Default 110 BPM (clamped to 80–140). Each move is a smooth periodic function of the beat, with a nod of the upper spine on the beat, and moves crossfade over a beat either side of each boundary. The legs keep the feet planted: they lean against the hip sway and counter-turn the twist, and the leg on the lowered hip or with a pointed foot bends enough to stay off the floor. Tests check continuity across boundaries and the loop, per-joint limits, and that one foot is always flat and in place. The line beside the view says it is a computed loop, not motion capture and not this person's movement.
- Dance (video): a keyframe clip (`motion/keyframe-clip.ts`) made on this machine from a video by `python/motion/video_to_clip.py` (`docs/motion-from-video.md`). It is data, so it is checked against a zod schema before it plays: per frame and joint a quaternion relative to the parent in the body frame, and the hips' sideways offset over the feet. Between frames the player slerps; at the end it crossfades the last 0.5 s into the start, so the loop has no seam. It plays in place like the walk. When the clip has contact flags, a planted foot is laid flat and held where its footfall began with two-bone IK on the thigh and shin, blended over 0.1 s (`motion/foot-contact.ts`); with both feet planted the pelvis is placed so the higher foot touches the floor, and the IK bends the other leg up to it. The clip lives in gitignored `data/motion/video-dance.json`, because one made from someone else's footage carries that footage's rights; `GET /api/motion/status` says whether it is there and `GET /api/motion/clip/video-dance` serves it (404 when absent, a plain 500 when the file is not a valid clip), both uncached. The browser asks for the clip only when the status says it is installed. The line beside the view says it was traced from a video by pose estimation, is approximate and is not this person's movement.
- The joint vocabulary has a `head` joint (ANNY's and Mixamo's `head` bone); the computed clips keep it at rest except the run.
- `motion/rig-map.ts` maps the clips onto two rigs by joint name: ANNY's (`root`, `spine05`, `upperleg01.L`, `lowerleg01.L`, `foot.L`, `upperarm01.L`, `lowerarm01.L`, …) and the scans' Mixamo-style names (`Hips`, `Spine`, `LeftUpLeg`, `LeftLeg`, `LeftFoot`, `LeftArm`, `LeftForeArm`, …, any prefix). Required joints missing or ambiguous: no binding, the buttons are disabled and a line says why. The body frame is measured on the rig at rest (hips to shoulders, right hip to left hip), so bone axis conventions do not matter.
- Walking is in place: after posing, the pelvis moves along the body's up axis so the lowest ankle or toe stays at its rest height.
- Bones are set in the existing frame loop (`motion/body-motion.tsx`), not with an `AnimationMixer`, since the clips are functions rather than keyframes. Frames stay on demand: about 60 fps while the body moves (a run at 170 steps a minute had only ten frames a step at 30 fps), none off screen or in a hidden tab. Posing costs under 0.1 ms a frame on the rigged male demo body (run, cycle and sleep, measured in Bun, 2,000 frames each). Stopping, switching bodies or unmounting restores the bind pose.
- The atlas layers cannot follow the bones, so while a clip plays the depth eases to the scan (the slider keeps its value and comes back when motion stops), and a line says so. Live vitals' organs are hidden with them.
- With `prefers-reduced-motion` the clip buttons are disabled and a line says why.

### Motion from a wearable day

**Follow day**, under the inline view, makes the body follow one day of wearable data (#52). It is a visual cue, not a physiological simulation, and the first line beside the view says so. The mapping is pure and tested (`motion/day-motion.ts`):

- **Clip:** the day's longest workout picks it by sport: run (run, jog, treadmill), walk (walk, hike) or cycle (cycling, biking, spinning). Strength, swimming and any other sport have no clip, so the body stands at rest (Idle), as on a day without a workout; a line says which.
- **Rate:** the cadence sets the clip's speed, as steps a minute for walk and run and crank turns a minute for the cycle. The playback rate is that cadence over the clip's own (walk 105, run 170, cycle 80), and the line gives both. A recorded cadence (60 to 150 walking, 120 to 220 running, 30 to 140 cycling) is used as it is; no export in the app has one yet. Next, a recorded distance and duration (Oura and Whoop workouts) give the pace, and the pace a cadence by a rough straight-line fit to typical adult values, not the person's own: running 135 + 3 × km/h (165 at 10 km/h), clamped to 150 to 195; walking 47 + 13 × km/h (112 at 5 km/h), clamped to 80 to 135. Cycling cadence does not follow speed, so a ride keeps the generic rate. Synthetic workouts record only minutes, so for them alone a pace is assumed from the length, a shorter session being taken as a faster one: running 12 km/h at 20 minutes down to 9 km/h at 90, walking 5.5 to 4.5 km/h, cycling 90 to 80 turns a minute, clamped at both ends. A person's own workout never gets an assumed pace; without cadence or pace it plays at the generic rate and the line says so.
- **Night:** Day or Night beside the day select. Night lies the body on its back and breathes at the respiratory rate of the night that ended on that day's morning (Oura and the synthetic series date a night by the day it ends); a missing or implausible rate (outside 3 to 60 a minute) lies still. There is no lying clip, so the whole rig is turned at the pelvis (pitched back 90°, then turned 90° to lie across the view) with a resting pose, raised 3 cm so the hips, chest and head joints sit 9 to 13 cm above the floor (`motion/sleep-pose.ts`); the chest and shoulders rise with each breath.
- **Cycle clip:** `motion/cycle-pose.ts` pedals in place with no bike drawn: the ankles follow a 17 cm crank circle 18 cm in front of and 66 cm below the hips, the leg angles come from two-bone geometry on a 44 cm thigh and shin (knee about 107° at the top of the stroke, 30° at the bottom), the trunk leans about 40° with the hands forward, and the body is raised between strokes so the hips stay level.
- **Data:** the Demo reads its synthetic person's series through `GET /api/motion/days/:subjectRef` (synthetic display scope, one audit row `motion.days`): `workout-<sport>` minutes, the night's sleep (`93832-4`) and respiratory rate (`9279-1`), counted only on a day the series has a night, since Synthea's clinic vitals share the code. Self reads its own Oura and Whoop workouts (duration and distance) and the daily respiratory rate from the wearable summaries the Biomarkers tab reads, in the browser. Other subjects have no days. Only the 28 days ending on the newest day are listed, newest first. The development database holds no synthetic wearable series (`docs/warehouse.md`), so there the Demo says "This synthetic person has no synthetic wearable series."; the screenshots for #52 came from a throwaway database with the series ingested.
- Pressing a toolbar clip stops following; following again starts from the chosen day. The heartbeat and breathing of Live vitals are unchanged: they move the atlas organs, which hide while the body moves, as for every clip.

### Show me my day

**Show me my day**, under the inline view for the Demo, lists one synthetic day of heart rate, blood glucose and sensor glucose (`99504-3`, its own measure) as beats in time order: the time, the event, the value line and the body sentence, drawn exactly as the server wrote them. The day picker holds the Demo person's days with readings, newest first, and **Illustrative day (mock)**, the made-up day of `packages/query-tools/fixtures/mock-day.json` with blood and sensor glucose side by side (`mockDayReadings`), labelled as mock and never mixed with a person's readings. The glucose thresholds switch between without and with diabetes. The notice, "Times are UTC" and the placeholder note always show with a day. Pressing a beat turns the twin to the beat's `view`: its organ or system lit as a chat focus is (`focusHighlights`), at its layer, with a line under the beat naming what the twin shows. Pressing it again lets go, and a pick on the body or a Biomarkers row is never cleared by it. **Worth a look** lists the day's windows past a threshold, each with its time, signal, furthest value and rule as given, and a button that presses its beat; it says it marks a moment to look at, not a verdict. A window's beat carries an eye icon and its words, a hollow diamond on the line and a dashed outline, so it reads without colour. **Week and month**, for a person's day, sums up the 7 or 30 UTC days ending on it with the functions `show_my_period` uses: blood glucose average and the share of readings within and past the placeholder range (a share of readings, not of time), sensor glucose the same way on its own line with the lag note when the period has a sensor reading (its own capped read over the period only), resting heart rate and HRV as medians of the last 7 days against the 28 before with the fitted change a week in words, and recovery as not recorded. Its lines are written on the server (`GET /api/digital-twin/period/:subjectRef`, audit `digital-twin.period`), from a read of the period and the 35 days its trends compare; the mock day has none. **Previous beat** and **Next beat** above the timeline step through the day, stopping at the ends, with a line saying which beat of how many; on a beat, the arrow keys, Home and End do the same and move the focus. The beats scroll in their own box, so the buttons stay in view. Three or more steady readings in a row with the same event fold into one row, one line per signal as its beat line names it (blood and sensor glucose apart) with its time span and its lowest and highest value as the beat lines round them ("06:00–07:00 · Heart rate, 74–77 /min"); the row opens to show each beat, and a step into a folded run opens it. The server still sends every beat; the fold only groups them.

- **Data:** `GET /api/digital-twin/days/:subjectRef` lists the days (audit `digital-twin.day.list`), `GET /api/digital-twin/day/:subjectRef?day=&profile=` returns one day (audit `digital-twin.day`), and `GET /api/digital-twin/day?profile=` the mock day (no subject, no audit row). The person's routes check the Demo cohorts and read through the same path as the Demo's lab values; the day is built with the functions `show_my_day` uses (`readingsFromRows`, `dayBeats`, `redWindows`) and returned in the kiosk shape of [kiosk-day.md](kiosk-day.md). A unit other than /min or mg/dL, or more than 5000 rows in a day, is refused with a sentence, as `show_my_day` refuses it.

## Blender pipeline

Blender is a build tool here, never part of the app. `scripts/blender/` holds Python scripts that run headless in Blender 5.2.x LTS, and a bun wrapper that finds Blender, checks inputs and reads the results:

```bash
bun run blender:self-check                 # both scripts on tiny synthetic meshes
bun run blender:fit-atlas                  # every rigged demo body × atlas
bun run blender:fit-atlas --body anny-adult-f --atlas hra-f --render-dir <dir> [--stretch]
bun run anatomy:quantise-fitted            # the fitted files the viewer serves (below)
bun run blender:cleanup                    # the damaged-ANNY demo below
bun run blender:cleanup --in <glb> --out-dir <dir> [--lods 0.5,0.25] [--voxel 0.01]
```

- Blender comes from `BLENDER_BIN`, else `blender` on `PATH`. Without it the wrapper says so and exits 0, so CI (which has no Blender) skips. Another series than 5.2 stops with a message, in the wrapper and again in each script (`twinblend/blender_env.py`), because importer, exporter and operators were checked on 5.2.3.
- Each script starts with a header naming its inputs and outputs. They use no randomness except the cleanup's damage, which has a fixed seed; a second run of a fit gave the same SHA-256 as the first.
- The fit reads only the pinned atlases and rigged bodies, after checking their SHA-256 (`scripts/blender/fit-plan.ts`). The cleanup refuses any path under `data/vitronic/`: it has been run only on the synthetic ANNY body.
- Outputs go to `data/anatomy/fitted/` and `data/anatomy/cleanup-demo/`, inside the gitignored anatomy dir, and are never committed. Each fit writes `<body>.<atlas>.fitted.glb` (meshopt, node names and extras kept, no normals or materials, like the pinned files) and `<body>.<atlas>.report.json` (input and output SHA-256, joints before and after, stretch), and the wrapper writes `fit-report.json` for all of them.
- Pure TypeScript (binary lookup, job plan, report schema and table) is tested in `scripts/blender/*.test.ts`. The Python geometry has its own checks, run by `blender:self-check`.

### Per-limb atlas fit

`fit_atlas.py` fits each atlas to a rigged ANNY body at its bind pose, limb by limb:

1. Scale to the body's height, feet on its floor, boxes centred: the app's demo fit ("before" below).
2. Joints from the atlas's bones, split into loose parts (one per bone): hip and shoulder are spheres fitted to the femoral and humeral heads, knee is between the femur's lowest band and the tibia's highest, ankle between the lowest bands of tibia and fibula, elbow and wrist the same with humerus, radius and ulna (`twinblend/atlas_rig.py`). Every bone part below the ankle and within 25 cm of it (scaled to a 1.70 m atlas) belongs to the foot; at 15 cm, as before, the toe tips of BodyParts3D stayed with the trunk. The toe tip is the far end of the foot bones' main axis (the band within 1 cm of it, about the second toe), the middle fingertip the far end of the hand bones', and the palm normal the hand bones' thinnest axis, signed by the thumb's side: the radius, the shorter forearm bone, carries the thumb. HRA has femur, tibia, fibula and patella in its knee meshes but no foot or arm bones, so its foot is a short synthetic segment from the ankle that does not turn, and its arms are not fitted: they move with the trunk. The report says so in its notes, and HRA's fitted files are byte for byte what they were.
3. An armature on those joints, and weights for every vertex. Bones are rigid to their segment; organs (digestive, respiratory, metabolic, endocrine, reproductive, and HRA's unmapped groups) are rigid to the trunk. Muscles, vessels, nerves and connective tissue blend by distance to the nearest bones, each connected piece only between the segments it mostly lies along, so a thigh muscle never follows the hand beside it. The skin blends over every segment, counting a bone only when the line to it does not cross the skin again, then smoothed over its edges.
4. Pose: the trunk moves sideways and forwards so the hip midpoints meet (never up or down). Each thigh and shin turns toward ANNY's knee and ankle (`lowerleg01`, `foot`) and keeps its length; with arm bones the upper arm and forearm do the same toward elbow and wrist (`lowerarm01`, `wrist`). Each foot follows its ankle and turns about the vertical until its toe tip points at ANNY's second toe tip (`toe2-3`'s tail); only the yaw is matched, so the sole stays level. Each hand follows its wrist, turns to point at ANNY's middle fingertip (`finger3-3`'s tail), then rolls about that line until its palm faces like ANNY's (the z axis of `metacarpal2`, signed with the index and little fingers' knuckles, `finger2-1` and `finger5-1`): `aim_twist` in `twinblend/geometry.py`. The forearm takes half of that roll about its own axis and the upper arm 15 %, so the skin and muscles between them twist in steps rather than all at the wrist. Bone lengths are kept here too. The pose is applied, and the joints are found again on the result: "after" measures the output file.

Measured 2026-11-09 on the pinned files. Centimetres, left / right; "out" is side to side, positive when the atlas joint stands outside the body's; "up" is positive when it stands higher.

| Body   | Atlas       | Joint            | Distance before (L / R) | Out, up before             | Distance after | Out, up after            |
| ------ | ----------- | ---------------- | ----------------------- | -------------------------- | -------------- | ------------------------ |
| Male   | BodyParts3D | hip              | 5.5 / 5.5               | −2.7 / −2.7, −3.4 / −3.4   | 4.3 / 4.3      | −2.7 / −2.7, −3.4 / −3.4 |
| Male   | BodyParts3D | knee             | 10.7 / 10.7             | −9.2 / −9.2, −5.5 / −5.5   | 4.8 / 4.8      | 0.4 / 0.3, −4.8 / −4.8   |
| Male   | BodyParts3D | ankle            | 13.0 / 13.1             | −12.9 / −13.0, −0.4 / −0.5 | 0.7 / 0.7      | −0.2 / −0.2, 0.7 / 0.7   |
| Male   | BodyParts3D | toe tip          | 7.4 / 7.4               | −6.6 / −6.7, −0.8 / −0.7   | 3.6 / 3.6      | 0.0 / 0.0, 0.4 / 0.4     |
| Male   | BodyParts3D | elbow            | 2.4 / 2.4               | −1.9 / −1.9, −0.9 / −0.9   | 0.4 / 0.4      | 0.0 / 0.0, −0.4 / −0.4   |
| Male   | BodyParts3D | wrist            | 3.5 / 3.4               | 0.7 / 0.8, 1.0 / 1.0       | 2.4 / 2.4      | −0.1 / −0.1, 2.3 / 2.2   |
| Male   | BodyParts3D | middle fingertip | 10.9 / 10.4             | 9.7 / 9.2, 4.7 / 4.6       | 5.2 / 5.1      | 1.0 / 1.0, 4.8 / 4.8     |
| Male   | HRA female  | hip              | 10.2 / 10.3             | −0.7 / −0.7, −9.1 / −9.1   | 9.1 / 9.1      | −0.7 / −0.7, −9.1 / −9.1 |
| Male   | HRA female  | knee             | 8.6 / 8.6               | −2.9 / −2.9, −8.0 / −8.0   | 7.6 / 7.6      | 0.9 / 0.9, −7.5 / −7.5   |
| Male   | HRA female  | ankle            | 4.9 / 4.9               | −4.9 / −4.8, 0.2 / 0.2     | 1.0 / 1.0      | −0.2 / −0.2, 1.0 / 0.9   |
| Male   | HRA male    | hip              | 6.2 / 6.4               | −2.7 / −2.7, −3.5 / −3.4   | 4.4 / 4.3      | −2.7 / −2.7, −3.5 / −3.4 |
| Male   | HRA male    | knee             | 5.1 / 5.0               | −2.5 / −2.6, −4.2 / −4.1   | 3.8 / 3.7      | 0.1 / 0.2, −3.8 / −3.7   |
| Male   | HRA male    | ankle            | 4.7 / 4.4               | −0.1 / −0.1, 1.2 / 1.3     | 1.1 / 1.2      | 0.1 / 0.1, 1.1 / 1.2     |
| Female | BodyParts3D | hip              | 2.9 / 2.9               | −1.5 / −1.5, −1.6 / −1.6   | 2.2 / 2.2      | −1.5 / −1.5, −1.6 / −1.6 |
| Female | BodyParts3D | knee             | 7.6 / 7.6               | −5.7 / −5.7, −4.8 / −4.8   | 4.6 / 4.6      | 0.3 / 0.3, −4.6 / −4.5   |
| Female | BodyParts3D | ankle            | 8.9 / 8.9               | −8.8 / −8.9, −0.8 / −0.9   | 0.3 / 0.3      | −0.1 / −0.1, −0.2 / −0.2 |
| Female | BodyParts3D | toe tip          | 4.3 / 4.3               | −3.0 / −3.1, −0.4 / −0.4   | 2.3 / 2.2      | 0.0 / 0.0, 0.2 / 0.3     |
| Female | BodyParts3D | elbow            | 3.5 / 3.5               | −1.0 / −1.0, 1.8 / 1.8     | 2.3 / 2.3      | −0.5 / −0.5, 2.2 / 2.2   |
| Female | BodyParts3D | wrist            | 5.5 / 5.5               | 0.5 / 0.6, −0.2 / −0.2     | 0.8 / 0.8      | −0.1 / −0.1, 0.7 / 0.7   |
| Female | BodyParts3D | middle fingertip | 9.0 / 8.5               | 7.7 / 7.2, 2.2 / 2.1       | 2.2 / 2.1      | 0.3 / 0.3, 2.0 / 2.0     |
| Female | HRA female  | hip              | 7.5 / 7.7               | 0.4 / 0.4, −6.9 / −6.9     | 7.0 / 6.9      | 0.4 / 0.4, −6.9 / −6.9   |
| Female | HRA female  | knee             | 7.5 / 7.4               | 0.1 / 0.1, −7.2 / −7.2     | 7.0 / 7.0      | 0.5 / 0.6, −7.0 / −7.0   |
| Female | HRA female  | ankle            | 1.6 / 1.4               | −1.4 / −1.4, −0.3 / −0.3   | 0.2 / 0.2      | −0.1 / −0.1, 0.1 / 0.1   |
| Female | HRA male    | hip              | 3.6 / 3.8               | −1.5 / −1.5, −1.8 / −1.7   | 2.3 / 2.2      | −1.5 / −1.5, −1.8 / −1.7 |
| Female | HRA male    | knee             | 4.5 / 4.2               | 0.5 / 0.4, −3.6 / −3.5     | 3.6 / 3.5      | 0.2 / 0.2, −3.6 / −3.5   |
| Female | HRA male    | ankle            | 6.2 / 5.9               | 3.0 / 3.0, 0.7 / 0.8       | 0.3 / 0.3      | 0.2 / 0.2, 0.2 / 0.2     |

Elbows and wrists (BodyParts3D only) land within 2.4 cm; shoulders are not moved, apart from the upper arm's small roll: 2.5 cm off on the male body, and on the female body 4.3 cm, up from 3.3, because the trunk's shift to the hips carries them.

Feet and hands (BodyParts3D only; HRA has no foot or hand bones). Angles in degrees between the atlas's and ANNY's: where the foot points (ankle to toe tip, seen from above), where the hand points (wrist to middle fingertip) and which way the palm faces; and the share of the foot's or hand's bone vertices inside ANNY's skin (behind the nearest face).

| Body   | Atlas       | End         | Angle before (L / R) | Angle after | Bones inside skin before | After       |
| ------ | ----------- | ----------- | -------------------- | ----------- | ------------------------ | ----------- |
| Male   | BodyParts3D | foot points | 20° / 19°            | 1° / 1°     | 5 % / 5 %                | 94 % / 95 % |
| Male   | BodyParts3D | hand points | 26° / 24°            | 2° / 2°     | 23 % / 23 %              | 73 % / 78 % |
| Male   | BodyParts3D | palm faces  | 106° / 106°          | 9° / 9°     |                          |             |
| Female | BodyParts3D | foot points | 20° / 19°            | 0° / 0°     | 22 % / 23 %              | 91 % / 92 % |
| Female | BodyParts3D | hand points | 24° / 22°            | 1° / 1°     | 1 % / 1 %                | 69 % / 75 % |
| Female | BodyParts3D | palm faces  | 106° / 106°          | 10° / 10°   |                          |             |

- BodyParts3D stands in the anatomical position: feet turned out about 20°, palms forward, thumbs out. ANNY's feet point straight ahead and its hands hang with the palms facing the thighs, so each hand rolls about 107° (inward), the forearm 54° and the upper arm 16°.
- Toe tips land 2.2 to 3.6 cm behind ANNY's and fingertips 2.1 to 5.2 cm short (almost all along the foot and the hand): the atlas's feet and hands are smaller than ANNY's at the same height, and bones keep their length. The palms stay 9 to 10° apart, likely because ANNY's fingers are curled and the atlas's straight, which tilts the plane the hand's bones lie in.
- Against #525's fit on the male body, where each foot only followed its ankle and each hand turned with its forearm, measured the same way on its output: feet 15 to 16° off and 72 to 73 % inside the skin (94 to 95 % now), hands 22 to 24° off and 48 % inside (73 to 78 %), palms 106° off (9°), toe tips 7.7 cm from ANNY's (3.6) and fingertips 10.2 cm (5.2).

- Ankles land within 0.2 to 1.2 cm (the 1.0 to 1.2 cm are the HRA atlases on the male body): each leg turns toward ANNY's ankle, and the atlases' legs are about as long as ANNY's overall.
- Knees sit 3.5 to 7.6 cm low, almost all vertically. Bones keep their length, and ANNY's rig puts the knee (`lowerleg01`) higher up the leg than the atlases' knee joint line, so a rigid thigh aimed at ANNY's knee falls short of it. Making it meet would mean shortening each thigh and lengthening each shin, which would put the bones out of proportion; the default does not.
- Hips are not moved, because the pelvis is rigid with the trunk: the atlases' femoral heads sit 1.6 to 9.1 cm below ANNY's `upperleg01` heads.
- `--stretch` (opt-in) also scales each limb segment along its own axis so knee and ankle land on ANNY's: every knee and ankle then lands within 0.5 cm, with thighs 8 to 17 % shorter and shins 9 to 22 % longer (HRA female most) and forearms changed by −6 to +11 %. Each report lists its factors (`stretch`, all 1 by default).
- `--render-dir` writes front renders (1440 × 1080, Eevee) before and after per pair: bones ivory, vessels red, ANNY as blue glass, ANNY's joints green, the atlas's magenta.

### Fitted atlas in the viewer

The Digital Twin can show the fitted atlas on the rigged demo bodies, behind an opt-in. By default it loads the pinned atlases with #518's stance, as before.

- **Quantise.** Blender writes float positions without `KHR_mesh_quantization`. `bun run anatomy:quantise-fitted` (`scripts/blender/quantise-fitted.ts`, glTF-Transform and meshoptimizer, both MIT, dev dependencies) stores positions as 14-bit integers per mesh and colours as 8 bits, reorders vertices for meshopt and compresses with `EXT_meshopt_compression` without lossy filters; node names and extras are kept. It measures every vertex against Blender's: the worst moved 0.11 to 0.12 mm (it refuses anything over 1 mm). It reads Blender's output only when it matches the pinned `sourceSha256`, and writes `<body>.<atlas>.fitted.quantised.glb` (`.partial`, then rename) only when the bytes match the pin, so another Blender or encoder never shows silently. A second Blender fit (female × BodyParts3D, after the feet and hands were turned) and a second quantise of all six gave the same SHA-256.
- **Pins** in `packages/anatomy/fitted-atlases.ts`, served by `GET /api/anatomy/fitted/:fittedId` with the other anatomy files' rules. Installed means present at exactly the pinned size, as for the atlases.

| Body   | Atlas       | Blender (bytes) | Quantised (bytes) | Pinned atlas (bytes) | Quantised SHA-256                                                  |
| ------ | ----------- | --------------- | ----------------- | -------------------- | ------------------------------------------------------------------ |
| Male   | BodyParts3D | 15,935,920      | 9,726,192         | 10,333,316           | `f295abd39072c0180e2f1ed5fe822c2d51b7aa474abbddf3d51d806f5fc88375` |
| Male   | HRA female  | 23,559,348      | 13,597,576        | 15,388,344           | `bc758cc2a933bcb05127264fb559cb935039e0e6dae082db82105f58af3a79ee` |
| Male   | HRA male    | 12,284,868      | 7,630,324         | 8,489,716            | `f16bfdbea9e8ad88ebd236802732b4fd6a8f81f992eb3fb2ac970e5ff5d2be86` |
| Female | BodyParts3D | 15,917,972      | 9,690,972         | 10,333,316           | `2556fcb885f637fc41b2f9746d9552cfd187203c3ab4c614c5bca7300feab1df` |
| Female | HRA female  | 23,535,304      | 13,553,344        | 15,388,344           | `0fd52020d138c6b466e62e1f15bfc27fbcb1da17eb20f5f6a148a231ba593839` |
| Female | HRA male    | 12,269,252      | 7,491,840         | 8,489,716            | `bc42a4a79fc872d2e2488882bed0ad48ef1008fc4e2f681f9e5a35d10430b23e` |

- **Opt-in.** "Fit atlas to body" in the Anatomy panel, off by default; `ANATOMY_FITTED_ATLAS=true` starts it on. It shows only for a rigged demo body whose fitted file for the atlas shown is installed; otherwise it is hidden and nothing else changes. Ticked, with another atlas that has no fitted file, the usual fit shows. When to offer it is pure (`features/digital-twin/anatomy/fitted-option.ts`).
- **Placement.** The file is in the rigged body's own frame, so it takes the body's world transform (the demo body's Rx(+90°)) instead of `fitAtlasToScan`'s scale and centring (`placeFittedAtlas`, `packages/anatomy/fit.ts`). It is refused, and the panel says the anatomy could not be fitted, when the file's height is not within 3% of the body's.
- **Stance.** The fit was made on the unposed body, so `DEMO_STANCE` is 0° while it shows; unticking puts #518's stance back.
- **Copy.** The fit note says the atlas was refitted to the demo body limb by limb in Blender, bones keeping their length, that feet and hands, where the atlas has their bones, point and face like the body's, with the measured ankle and knee figures above, and that the body stands unposed. The credit keeps the atlas's own attribution and says "refitted limb by limb to this body in Blender by TwinLLM, bone lengths kept". The licence notes under "Licences" below apply to these files.
- Not done: the scans are never refitted, and the fitted atlas does not follow the bones while a clip plays (it fades out like the pinned one).

### Mesh cleanup

`cleanup_mesh.py` is for later work on scans: merge by distance, drop loose geometry, fill holes, triangulate, make normals consistent and outward, Taubin smoothing (5 passes, shape-keeping), an optional voxel remesh (`--voxel`, metres), and decimated LODs (`--lods`, default 0.5 and 0.25), each exported to glTF, with a JSON report of triangles, open edges, holes, non-manifold and inconsistently wound edges, and outward volume.

Tested only on the static ANNY male, damaged on purpose (seed 7: 8 holes, 6 flipped patches, 2 mm noise) and compared with the undamaged body:

| Step         | Triangles     | Holes | Open edges | Non-manifold | Wrongly wound | Mean / p95 distance |
| ------------ | ------------- | ----- | ---------- | ------------ | ------------- | ------------------- |
| Damaged      | 27,388        | 8     | 48         | 72           | 64            | 1.53 / 3.90 mm      |
| Cleaned      | 27,420        | 0     | 0          | 0            | 0             | 0.80 / 1.99 mm      |
| LOD 1, LOD 2 | 13,710, 6,854 | 0     | 0          | 0            | 0             |                     |
| Voxel 1 cm   | 61,172        | 0     | 0          | 0            | 0             | 0.80 / 1.98 mm      |

### Licences

- Fitted atlases are derivatives of the atlases and keep their credits (see "Atlases" and `NOTICE`). BodyParts3D: the BodyParts3D credit; until DBCLS confirms the relicence in writing, the worst case is share-alike under CC BY-SA 2.1 JP on those model files, never on this code. HRA: CC BY 4.0, citing the HRA 3D reference organs (Browne et al. 2022) and "Courtesy of the U.S. National Library of Medicine", since HRA's organs come from the Visible Human data.
- Cleaned ANNY meshes keep ANNY's licence and credit (Apache-2.0 code over CC0-1.0 assets).
- The scripts are this repository's code. They run inside Blender (GPL) as plain scripts, are not Blender add-ons and ship no Blender code; what they export carries only the licences of its inputs.
- No SMPL or SMPL-X asset is used, and ANNY's SMPL-X topology option stays off.

## Privacy

Atlases are downloaded once from the org's deployment; nothing about the user is sent. The scan, its fit and the layers never reach the chat prompt (see `docs/vitronic.md`).
