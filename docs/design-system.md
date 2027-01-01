# Design system

The shared rules for every screen of the TwinLLM website: spacing, type, cards
and panels, popups, screen widths, touch and contrast. Colours, typefaces and
the logo are in [brand.md](brand.md); this page builds on it and does not
repeat it.

Status: the tokens are in `app/globals.css` (see Tokens below); pages move onto
them one area at a time.

Units: px is a screen pixel; rem is the root text size, 16 px (so 1rem = 16 px,
and on the booth panel, where the root doubles, everything doubles with it).

## Principles

1. **One step, one meaning.** Every space, size and corner comes from the
   scales below. A value that is not on a scale is a bug.
2. **A box follows its own width, not the window's.** The same card looks right
   in a page grid, in the narrow side panel and on a phone.
3. **Nothing covers anything.** A control never sits on top of another control,
   and an open panel is never cut off.
4. **Every popup closes the same way.**
5. **Checked at five widths, light and dark,** before a change is ready.

## Spacing

One scale on a 4 px grid. Use `gap` on the parent for space between siblings;
margins only where `gap` cannot reach.

| Step | px  | Class | What it is for                                                                  |
| ---- | --- | ----- | ------------------------------------------------------------------------------- |
| 1    | 4   | `1`   | an icon and its label in a small control; a label stacked over its value        |
| 2    | 8   | `2`   | items side by side: chips, buttons, a label and its field                       |
| 3    | 12  | `3`   | rows in a list or a card; cards in a panel; the padding of a narrow card        |
| 4    | 16  | `4`   | the padding of a card or panel; cards in a page grid; the page gutter on phones |
| 5    | 20  | `5`   | the padding of a wide card                                                      |
| 6    | 24  | `6`   | groups inside a page section; the page gutter from 640 px; dialogs              |
| 8    | 32  | `8`   | page sections (`--page-section`)                                                |
| 10   | 40  | `10`  | above and below the page (`--page-block`)                                       |
| 16   | 64  | `16`  | empty states only                                                               |

- 2 px (`0.5`) and 6 px (`1.5`) are allowed only inside a control: a chip's or
  badge's own padding.
- Not used: 10 px (`2.5`), 14 px (`3.5`), 28 px, and any written pixel value.
- Named roles, so a change happens in one place: `--space-inline` (8),
  `--space-row` (12), `--card-pad` (16, see cards), `--panel-pad` (16),
  `--card-gap` (12, cards in a panel) and `--card-gap-grid` (16, cards in a
  page grid). The page frame keeps its
  tokens from #460 (`--page-gutter`, `--page-block`, `--page-section` and the
  four page widths).

## Type

Selecta for words, ABC Diatype Semi Mono for labels and numbers, as in
brand.md. Each role has one size and its own line height.

| Role       | Size / line height | Face and weight            | Where                                                     |
| ---------- | ------------------ | -------------------------- | --------------------------------------------------------- |
| Display    | 36 / 40            | Selecta Regular            | the page title, once per page (`.text-display`)           |
| Section    | 20 / 26            | Selecta Regular            | a section heading, `h2` (`text-section`)                  |
| Title      | 16 / 24            | Selecta Medium             | a card or panel title, `h3`                               |
| Body       | 16 / 24            | Selecta Regular            | reading text: chat answers, docs; long paragraphs 16 / 26 |
| Interface  | 14 / 20            | Selecta Regular            | controls, panel and card text, table cells                |
| Caption    | 12 / 16            | Selecta Regular            | sources, credits, helper text, timestamps                 |
| Eyebrow    | 12 / 16            | Mono, uppercase, spaced    | a small label above a heading or value (`.text-eyebrow`)  |
| Hero       | 44 / 48            | Mono Bold, even figures    | the headline number of a wide card (`text-hero`)          |
| Readout    | 36 / 40            | Mono Regular, even figures | the headline number of a medium card (`.text-readout`)    |
| Figure     | 24 / 32            | Mono Bold, even figures    | the headline number of a narrow card; numbers in a row    |
| Chart axis | 13 / 16            | Mono Regular               | chart labels only (`text-axis`)                           |

- **12 px is the smallest text.** Small text is Caption; chart labels are
  Chart axis. `infrastructure/ui-kit/type-look.test.ts` checks both this and
  the Semibold rule below.
- Weights: Regular; Medium for emphasis and titles; Bold only for mono numbers.
  No Semibold (Selecta has none, so the browser guesses). Mono is never Medium.
- Wider line spacing (`leading-relaxed`) only for reading text of three lines
  or more, never for short interface text.
- A headline number steps down with its card's width (Hero, Readout, Figure;
  see cards), never by the window.
- Twin Recap's story cards keep their poster type that scales with the card.
  The kiosk (`/kiosk`) keeps its own scale.

## Cards and panels

**A card** is one framed block: `.surface` or the `Card` component, card
background, a 1 px border, the card corner. **A panel** is a column that holds
cards or controls, such as the third beside the picture on Body.

**One frame deep.** A card never sits inside another card. Inside a card,
groups are separated by space or a thin rule, never by a second border. A panel
is not itself framed when it holds cards.

**Cards follow their own width.** Each card is a container, and its padding,
columns and headline number follow the card's width, using container queries
(`@container`, `@xs:`, `@lg:`), not window breakpoints (`sm:`, `lg:`):

| Card width            | Padding | Columns                             | Headline number |
| --------------------- | ------- | ----------------------------------- | --------------- |
| narrow, under 320 px  | 12 px   | one; labels above values            | Figure 24       |
| medium, 320 to 512 px | 16 px   | two for short label and value pairs | Readout 36      |
| wide, 512 px and more | 20 px   | up to three                         | Hero 44         |

320 px and 512 px are Tailwind's `@xs` (20rem) and `@lg` (32rem).

Every card:

- works from 256 px wide (the side panel on a 1024 px screen) to the page's
  wide column, with no fixed height for text and nothing spilling out;
- lets long words and numbers wrap, and gives flex and grid children
  `min-width: 0`;
- cuts text short (`truncate`) only when the whole text is reachable, in a
  tooltip or the open view;
- keeps the data source and "synthetic data" label in its Caption line.

Panels: 16 px padding, 12 px between cards, scroll inside the panel and not the
page when the picture beside them is pinned. The Body layout from the redesign
plan stays: picture two thirds, panel one third, the same size on body, organ
and scan pages; on phones picture on top, panel below.

**Something floating over content reserves its space.** A button on the
picture (View, full screen) sits in a corner the content leaves free: the area
under it gets padding as tall as the button plus 12 px, so it never covers a
suggestion strip, a caption or another control. A panel it opens is either the
panel's own second face (as View does) or a popover drawn outside the card;
never inside a box with hidden overflow or a fixed height, where it is cut off.

## Popups

Four kinds. Choose by what the content is, then follow that kind's rule
exactly.

| Kind                                       | Use it for                                                      | Built on                        |
| ------------------------------------------ | --------------------------------------------------------------- | ------------------------------- |
| **Disclosure** (opens in place)            | long credits, licences, help, "how it works", advanced settings | `<details>`, `CollapsiblePanel` |
| **Popover or menu** (floats by its button) | a short choice, a picker, a small form, a few lines of help     | `ui-kit/popover` (Radix)        |
| **Sheet** (rises from the bottom)          | the phone form of any popover with more than a short list       | `ui-kit/bottom-sheet`           |
| **Dialog** (centre of the screen)          | search, an image, a step that needs an answer before going on   | native `<dialog>`               |

**Popovers, menus, sheets and dialogs all:**

1. close with the **Escape key**; when popups are stacked, Escape closes the top one only;
2. close with a **click or tap outside**, except a dialog holding unsaved
   input, which asks first;
3. have a visible **close button** (an X, top right, 44 px on touch), except a
   plain menu of choices, which closes when one is chosen;
4. move **focus** into the popup when it opens, keep it there while a dialog or
   modal sheet is open, and return it to the button that opened it;
5. close when their button is pressed again, and only one is open at a time;
6. are **never cut off**: drawn above the page (in a portal, or the dialog's
   top layer), kept 16 px inside the window edges, no taller than the space
   left, scrolling inside if longer;
7. look the same: popover background, 1 px border, 14 px corner, the one float
   shadow (see below), 8 px from their button, at most 320 px wide (a picker
   with search and rows, 400 px) or the window less 32 px;
8. never move the page under them when they open;
9. have **one scroll area**: a title or search field at the top and a footer
   stay pinned, and only the list between them scrolls. The height comes from
   the space the screen has, `min(var(--radix-popover-content-available-height), 36rem)`,
   never a fixed height on lists inside. Radix's collision handling stays on
   (`collisionPadding` 16), so the popup opens up or down, wherever there is
   room, rather than a fixed side;
10. hold **no native `<select>`** and open **no second popover**. A choice
    inside a popup is an inline list under its row, or a second face of the
    same popup with a Back button (as View does). A native select opens the
    system's own menu over its row and ignores the app's type and theme.

On a phone (under 768 px) a popover with more than a short list opens as a
sheet instead.

**Pickers with search** (choosing a model, a person, a skill) are a popover
of this kind:

- Built on `ui-kit/popover`; a sheet on phones. The list follows the combobox
  pattern: the search field keeps focus, the arrow keys move through rows,
  Enter chooses, and the number of results is announced.
- Search field pinned at the top: Interface size, 36 px high (44 px on touch),
  a search icon and the words "Search models" or the like. Escape first clears
  the search, then closes. On phones it does not take focus on its own, so the
  keyboard does not cover the list.
- Sections with an Eyebrow heading and a thin rule between them.
- A row is at least 44 px high, 8 px above and below, 12 px at the sides, and
  has three parts: on the left the name (Interface, Medium) with any mark as a
  word in a small outlined chip ("Tested by us"), never colour alone; under it a
  Caption line in mono with the facts ("5.2 GB · needs 8 GB memory"); on the
  right one action. The action is a Download button (32 px, 44 px on touch);
  while downloading, a thin progress bar under the row, the percentage and a
  Cancel button; when ready, the row can be chosen and the chosen row shows a
  tick. A row that cannot be used says why in its Caption line ("needs more
  memory than this Mac has").
- The size is always shown before Download is pressed.
- The button that opens the picker shows the current choice in a short form;
  the full name is in its accessible name and tooltip.

**Disclosures** are closed by default, open and close only with their own
summary row (at least 44 px on touch, with a chevron), and push the content
below them down. They need no Escape or outside click. Long credits and help
go here. Two things never hide inside a closed disclosure: "Research use only,
not clinical advice", and the way to the licence credits, which stays one
click away.

**Tooltips** only name or explain. They never hold something you need, because
touch screens cannot hover.

## The chat box

The one design for the box where a person asks TwinLLM something, on every
screen size. The website's chat box has it, and the apps follow it. Decided on
31 December 2026; it replaces the older desktop box with its row of controls
under the text.

- **One row:** a **+** button, the text field and **Send**, in a frame with
  round ends. Send becomes Stop while an answer is written. The field starts
  one line high, grows with the text and then scrolls; the buttons stay in
  line with it.
- **Every other choice is behind +:** sources, commands, images, the model,
  the effort, answers without a source and linked wearables. An action
  ("Add a source") and a setting with its current value are each one row and
  one button; linked wearables stand last, each with its own disconnect button.
- **The menu is a sheet on a small screen and a dropdown on a wide one.** On
  the website the change is at 1024 px, not at the 768 px of other popups. Both
  hold the same rows in the same order, with the title and the close button on
  one line above them. A setting opens inside the menu as a second face, with a
  Back button.
- **Above the box** stand only a model or effort that was changed and each
  linked wearable, as quiet chips. At the defaults there are none.
- **No "No lookup" note above the box.** The setting shows in the menu only. An
  answer that was not checked carries its own note, "Not checked against your
  records", on screen and in the export. Read aloud, it does not say so yet.

The menu follows the rules under Popups, with two exceptions: the dropdown
stands 20 px from the +, so that it is clear of the frame around the box, and
it is 400 px wide, because the model list opens inside it.

With voice switched on, its button stands beside Send. How the website builds
the box is in [phone-view.md](phone-view.md).

## Corners, shadow and layers

- **Corners:** controls 8 px (`rounded-md`); chips and pills round
  (`rounded-full`); small framed items inside a card (a figure, a row) 10 px
  (`rounded-lg`); popovers and menus 14 px (`rounded-xl`); **every card 20 px**
  (`rounded-card`, which `.surface` and `Card` give). Framed things that are
  not cards keep 14 px: toasts, the activity panel and the replay bar. The
  prompt box is one row with round ends, so its round buttons sit evenly in it.
- **Shadow:** one soft shadow, `shadow-float`, only under things that float
  above the page: popovers, menus, sheets, the buttons on the picture. Never on
  cards. In dark mode the lighter popover background and the border do the job.
  This changes brand.md's "no shadows" rule, which the site already breaks with
  several different shadows.
- **Layers**, lowest first: `--layer-raised` 10 (sticky rows, buttons on the
  picture), `--layer-header` 20, `--layer-sidebar` 30, `--layer-overlay` 40 (the
  sidebar peek, the drawer), `--layer-popover` 50. Dialogs and modal sheets use
  the browser's top layer and need no number. Today twelve different numbers
  are used.

## Screen widths

**Window breakpoints are for the shell only**: the sidebar, the drawer, whether
picture and panel sit side by side. Everything inside a card or panel follows
the card (see above).

| Name    | Width          | Class       |
| ------- | -------------- | ----------- |
| phone   | under 768 px   | below `md:` |
| tablet  | 768 to 1023 px | `md:`       |
| desktop | 1024 px and up | `lg:`       |

- Each width is written one way: `48rem` and `64rem` in CSS (`width < 48rem`,
  `width >= 64rem`), and one shared file for JavaScript (`infrastructure/ui-kit/screens.ts`).
  Today 640, 768 and 1024 px are each written three to five ways.
- `sm:` (640 px) stays only for the page gutter until its other uses move to
  container queries. `xl:` and wider are not used in new code.
- Above 1440 px the text columns keep their widths (the page widths from #460)
  and the picture grows. Lines of text stay under about 75 characters.

**Every change that touches a screen is checked at these sizes, light and
dark** (ten pictures per screen), with synthetic data:

| Width | Height | Stands for                           |
| ----- | ------ | ------------------------------------ |
| 375   | 812    | a phone (touch)                      |
| 768   | 1024   | a tablet upright (touch)             |
| 1024  | 768    | a small laptop, a tablet on its side |
| 1440  | 900    | a laptop                             |
| 1920  | 1080   | a desktop screen                     |

Also, when the page appears there: the booth panel (2160 × 3840, upright).
And once per area: the browser zoomed to 200 % at 1440 px, which must still
work without sideways scrolling.

## Touch and contrast

**Touch targets** (the web accessibility guideline, WCAG 2.2, level AA, and
Apple's guidance):

- on touch screens every control is at least 44 × 44 px (already in
  `globals.css`, #1054);
- with a mouse, icon buttons are at least 32 × 32 px, nothing below 24 × 24 px;
- at least 8 px between neighbouring targets;
- the area you can press may be larger than the drawn icon.

**Contrast** (same guideline, level AA), in both themes:

- text at least 4.5 : 1 against what is behind it; large text (24 px, or 19 px
  bold) at least 3 : 1;
- control edges, icons, chart marks and the focus ring at least 3 : 1;
- colours only from the tokens in brand.md; no faded text made with opacity,
  use `muted-foreground`; text on the 3D stage uses `--stage-foreground` or sits
  on a solid chip;
- colour is never the only signal; a status always carries a word;
- the focus ring is always visible and always an outline, never a box-shadow
  ring that a card can clip;
- each new colour pair gets a line in `brand-tokens.test.ts`.

Motion stays near zero: popups open without animation or with a fade under
150 ms, and every animation respects "reduce motion".

## What will change on screen

The token layer itself changes nothing on screen. The area pull requests that
follow bring these visible changes:

1. Text under 12 px becomes 12 px (credits, small labels).
2. Every card gets the same 20 px corner.
3. Every popover looks the same and closes with Escape, a click outside and a
   close button.
4. Section headings look the same on every page.
5. Cards in the narrow side panel get less padding and a smaller headline
   number, and stack to one column when narrow.
6. One soft shadow under floating things, replacing the several in use today.

## The phone apps

The iPhone and Android apps share the website's colours, its 20 px card
corner and the chart kit's pieces, and differ where a phone needs it. Each
difference is written here so it is a rule, not a drift. The values are in
`docs/design-tokens.json` (see Tokens). The apps take these values in their
own rounds, so until then an app may still differ from them.

- **Spacing** uses steps of 8 only: 8 within one thing, 16 within a group and
  between cards, 24 between groups, 40 between sections. The page margin and
  card padding are 20.
- **Cards** have a soft shadow in light mode (black at 6 %, 12 blur, 4 down)
  and a 1 pt edge in dark mode. The website's cards stay without a shadow.
- **Button corners** are about a quarter of the button's height: 8 for the
  website's controls up to 44 high, 14 for the phones' 52 to 56 high buttons.
- **Tiles** have corner 16; a tile's glow is its area colour at 18 %, radius 56,
  from the top left.
- **Switches** sit on a darker track in dark mode (`#171717`).
- **Motion** is more than the website's: the rings draw in and ripple once,
  and the twin rises on Today. Reduce motion turns each into a short fade.

## Tokens

All in `app/globals.css`, section "Design system tokens", checked by
`infrastructure/ui-kit/design-tokens.test.ts`.

The values the website shares with the iPhone, Android and Mac apps are in
`docs/design-tokens.json`: colours in light and dark, the six area colours,
and the phones' spacing, corners, rings and motion.
`infrastructure/ui-kit/shared-design-tokens.test.ts` checks the website's.
Each app is to keep a copy and check its own values against it, starting in
its next round; after that, a change lands in the file and in every copy
together.

| Role                             | Custom property                                                          | Class                                       |
| -------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------- |
| side by side, rows               | `--space-inline`, `--space-row`                                          | `gap-inline`, `gap-row`                     |
| card padding by width            | `--card-pad-narrow`, `--card-pad`, `--card-pad-wide`                     | `p-card-narrow`, `p-card`, `p-card-wide`    |
| panel padding                    | `--panel-pad`                                                            | `p-panel`                                   |
| cards in a panel, in a page grid | `--card-gap`, `--card-gap-grid`                                          | `gap-(--card-gap)`, `gap-(--card-gap-grid)` |
| type roles                       | `--text-caption`, `-interface`, `-body`, `-title`, `-section`, `-figure` | `text-caption` … `text-figure`              |
| existing type roles              | `.text-display`, `.text-readout`, `.text-eyebrow`                        | `text-hero`, `text-axis`                    |
| layers                           | `--layer-raised` … `--layer-popover`                                     | `z-(--layer-popover)`                       |
| the float shadow                 | `--float-shadow` (light and dark)                                        | `shadow-float`                              |
| window widths, for scripts       | `infrastructure/ui-kit/screens.ts`                                       | `md:`, `lg:` in classes                     |

## Components

The shared parts, all in `infrastructure/ui-kit/`. Look here before drawing a new
one; most files open with a comment on how the part
behaves.

| Component                           | What it is for                                                            |
| ----------------------------------- | ------------------------------------------------------------------------- |
| **Frames**                          |                                                                           |
| `card`                              | one framed block                                                          |
| `bento-grid`                        | a grid of cards that measures its own width: four, two or one column      |
| `hub-card`                          | a card that opens a page of its own: a title, one line and a short state  |
| `collapsible-panel`                 | a panel whose body folds away under its title and remembers the choice    |
| `setup-panel`                       | what a screen shows when this machine is not set up for it                |
| **Controls**                        |                                                                           |
| `button`                            | every button: primary, secondary, ghost or pill, in two sizes             |
| `segmented-control`                 | a row of choices where one is on and takes effect at once                 |
| `switch`                            | on or off                                                                 |
| `tabs`                              | faces of one page                                                         |
| `field`                             | a visible label, one input or select, and its hint or error               |
| `rating`                            | one to five stars, by mouse or keyboard                                   |
| `pagination`                        | pages of a long list                                                      |
| `back-link`                         | the quiet link to the parent page above a title                           |
| **Popups** (see Popups above)       |                                                                           |
| `popover`                           | a panel that floats by its button                                         |
| `bottom-sheet`                      | the same on a phone, risen from the bottom                                |
| `tooltip`                           | names or explains; no screen uses it yet                                  |
| **Asking first, and undoing**       |                                                                           |
| `confirm-step`                      | one question before a riskier or lasting change                           |
| `hold-to-confirm`, `hold-to-submit` | a button to hold, for what cannot be undone; the second submits a form    |
| `undo-button`, `deleted-line`       | a delete that can be taken back for a few seconds, and the line it leaves |
| **States and marks**                |                                                                           |
| `status-badge`                      | a state in words, with a dot                                              |
| `status-lattice`                    | a long job's state, name and timer                                        |
| `step-trace`                        | the steps of a piece of work while it runs, folded once it ends           |
| `legend`                            | which colour is which series                                              |
| `new-tab-note`                      | tells a screen reader that a link opens a new tab                         |
| `icons`, `nav-icons`                | the line icons, always beside words                                       |

Charts are apart, in `infrastructure/charts/`; which category has which colour is
in [brand.md](brand.md).

## How pages move onto it

1. **Token layer**, one pull request, no visible change: the spacing and type
   roles, layers, the float shadow and the shared screen widths in
   `globals.css` and `screens.ts`, with a test that reads `globals.css`.
2. **One pull request per area**, each small: popups first (the shared
   popover, and the hand-made menus moved onto it), then cards, then
   headings and type, then the five places: Twin, Body, My health, Lab,
   Settings.
3. Each change is checked against this page.
4. Every area pull request lists what it touches, keeps every function, and
   carries before and after pictures at the five widths, light and dark.

The audit behind this page (counts, file and line examples, clashes) was taken
on 25 December 2026 at commit 0bba9614.
