# The chat on a phone

Below the lg width (64rem) the chat is kept calm: one row to type in, a short home and
nothing floating over the thread. From lg the desktop layout is as it was. Everything here
changes only where things show; the settings, their defaults and what is sent are the same.

## Prompt bar

- One row: **+**, the box ("Ask TwinLLM") and Send, which becomes Stop while answers are
  written. The box grows as you type, up to about six lines. `@` and `/` still open their
  menus when typed.
- **+** opens the ask sheet (`BottomSheet`, a native `<dialog>`: focus moves in and comes
  back to +, Escape or a tap outside closes it). Its rows are Sources, Commands, Images,
  Model, Effort, Answers with no lookup and any linked wearables, each showing its current
  value; the pickers open inside the sheet. Commands types `/` in an empty box to open the
  list, since the short placeholder no longer mentions it; with words typed it says to
  clear the box first and changes nothing. Under them is the mode's own line, which a phone no
  longer shows under the bar.
- A setting that changes what an answer may contain shows as a quiet chip above the bar
  whenever it differs from its default (`features/compare/ask-settings.ts`): any mode but
  Auto, any effort but Balanced, answers with no lookup shown with a warning, and each
  linked wearable. At the defaults there are none. Tapping the chips opens the sheet.
  Attached images show as pictures in the bar, and sources named with `@` stay in the text,
  so nothing is sent unseen.
- The hint line under the bar shows on a phone only when it says more than the mode does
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
