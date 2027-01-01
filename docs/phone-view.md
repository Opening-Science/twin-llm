# The chat on a phone

Below the lg width (64rem) the chat is kept calm: one row to type in, a short home and
nothing floating over the thread. The prompt bar has the same design on every screen; the
rest of the desktop layout is as it was. Everything here changes only where things show; the
settings, their defaults and what is sent are the same.

## Prompt bar

On every screen, phone or desktop:

- One row: **+**, the box ("Ask TwinLLM") and Send, which becomes Stop while answers are
  written. The box grows as you type, up to about six lines (ten from lg). `@` and `/` still open their
  menus when typed.
- **+** opens the ask menu. Below lg it is a sheet from the bottom (`BottomSheet`, a native
  `<dialog>`), from lg a dropdown at the + (`Popover`). Either way focus moves in and comes
  back to +, and Escape, the close button or a tap outside closes it. Both draw the same
  menu (`features/compare/ask-menu.tsx`): the title and the close button on one line, then
  Add a source, Pick a command and Add an image, a thin rule, and Model, Effort and Answers
  without a source, each showing its current value, with any linked wearables last. A whole
  row is the button. A setting opens as a second face of the menu, with Back, and Back puts
  the focus on its row again. Pick a command types `/` in an empty box to open the list,
  since the short placeholder does not mention it; with words typed it says to
  clear the box first and changes nothing. Under them is the mode's own line, which is not
  shown under the bar.
- A mode other than Auto, an effort other than Balanced and each linked wearable show as a
  quiet chip above the bar (`features/compare/ask-settings.ts`). At the defaults there are
  none. The choice for answers without a source shows in the menu only; an answer it lets
  through carries its own note, "Not checked against your records", on screen and in the
  export, and says it first when read aloud. Tapping the chips opens the menu.
  Attached images show as pictures in the bar, and sources named with `@` stay in the text,
  so nothing is sent unseen.
- The hint line under the bar shows only when it says more than the mode does
  (a problem, a dropped model, an image notice); a screen reader still hears it.
- The page sets `interactive-widget=resizes-content`, so where the browser supports it an
  on-screen keyboard shrinks the page and the bar stays above it.

## Home and thread

- Home: the title, one short sentence and the first two suggested questions, with More for
  the rest. The full subtitle shows from lg. On a short screen the sentence steps aside
  while the keyboard is up (under 520 px tall), and with More open under 700 px the title
  steps aside too, so the pinned ask area never covers them.
- Running jobs: a ring with the number at the right end of the header row
  ([activity.md](activity.md)); the thread's "…" and the incognito button step left for it.
- Each answer keeps its specialist line and any withheld message; its speed, tokens and cost
  move to the end of "Show reasoning, evidence & speed".
- The research footer stays one line. Header buttons answer taps over at least 44 points,
  and the incognito button is drawn above the header's blurred band.
