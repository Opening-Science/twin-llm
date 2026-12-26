/** Keys for View (redesign step 2): R puts the body back, Escape turns the panel back. */

export type KeyLike = Readonly<{
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey?: boolean;
  defaultPrevented: boolean;
  repeat?: boolean;
}>;

/** What the key was pressed in, as far as these rules need it. */
export type KeyTarget = Readonly<{
  /** In a text field, a select or anything editable: a typed R is a letter. */
  typing: boolean;
  /** Inside a dialog, a popover or the part card: those take Escape first. */
  inLayer: boolean;
}>;

const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** Reads a DOM event target into a KeyTarget (null: nothing focused, the page). */
export const keyTarget = (target: EventTarget | null): KeyTarget => {
  if (!(target instanceof Element)) return { typing: false, inLayer: false };
  const html = target as HTMLElement;
  const typing =
    TYPING_TAGS.has(target.tagName) &&
    // A checkbox, switch or range is a control, not a place to type.
    !(
      target instanceof HTMLInputElement &&
      ["checkbox", "radio", "range", "button", "submit"].includes(target.type)
    );
  return {
    typing: typing || html.isContentEditable === true,
    inLayer:
      target.closest(
        '[role="dialog"]:not(.bottom-sheet-docked), dialog:not(.bottom-sheet-docked), [data-radix-popper-content-wrapper], .twin-pick-card',
      ) !== null,
  };
};

/** R, alone, not while typing and not handled already: back to the start. */
export const isResetKey = (event: KeyLike, target: KeyTarget): boolean =>
  (event.key === "r" || event.key === "R") &&
  !event.altKey &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.defaultPrevented &&
  event.repeat !== true &&
  !target.typing &&
  !target.inLayer;

/**
 * What one Escape on the body page does, one thing at a time: nothing when a dialog, a
 * popover, the part card or the peeking sidebar takes it; else it clears a picked part
 * first, and only then turns the panel back from View.
 */
export const viewEscapeAction = (
  event: KeyLike,
  target: KeyTarget,
  state: Readonly<{ pickShown: boolean; viewOpen: boolean; peekOpen: boolean }>,
): "none" | "clear-pick" | "close-view" => {
  if (
    event.key !== "Escape" ||
    event.defaultPrevented ||
    target.inLayer ||
    state.peekOpen
  )
    return "none";
  if (state.pickShown) return "clear-pick";
  return state.viewOpen ? "close-view" : "none";
};

/**
 * Where an open View is drawn: "turn" makes Your Twin's whole controls panel View (from lg);
 * "over" lies over a side panel elsewhere (a chat card, from lg); "sheet" is the docked
 * bottom sheet (below lg); "none" while closed or in full screen, which keeps its own bar.
 */
export type ViewPlacement = "none" | "turn" | "over" | "sheet";

export const viewPlacement = (
  state: Readonly<{
    open: boolean;
    hero: boolean;
    belowLg: boolean;
    fullScreen: boolean;
    /** Kept mounted out of sight behind Twin Replay: nothing of View shows. */
    background?: boolean;
  }>,
): ViewPlacement => {
  if (!state.open || state.fullScreen || state.background === true) return "none";
  if (state.belowLg) return "sheet";
  return state.hero ? "turn" : "over";
};

/**
 * Whether View shows the R beside "Back to the start": only where the key works, in Your
 * Twin's own panel. In a chat card R does nothing, as several bodies may stand there.
 */
export const resetKeyShown = (placement: ViewPlacement): boolean => placement === "turn";

/**
 * In a chat, Escape closes a body card's View while the focus is inside `card`: the picture,
 * what is under it and the side panel, not the Subject and Body menus above them. Another
 * card, and the rest of the chat, never hear it. Returns the clean-up.
 */
export const closeOnCardEscape = (
  card: EventTarget,
  onClose: () => void,
  readTarget: (target: EventTarget | null) => KeyTarget = keyTarget,
): (() => void) => {
  const onKey = (event: Event) => {
    const action = viewEscapeAction(event as KeyboardEvent, readTarget(event.target), {
      pickShown: false,
      viewOpen: true,
      peekOpen: false,
    });
    if (action !== "close-view") return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  };
  card.addEventListener("keydown", onKey);
  return () => card.removeEventListener("keydown", onKey);
};

/** On entering or leaving full screen: View closes; full screen opens with its controls. */
export const onFullScreenChange = (
  entering: boolean,
): Readonly<{ viewOpen: false; toolbarOpen: boolean; focus: "exit" | "view" }> => ({
  viewOpen: false,
  toolbarOpen: entering,
  focus: entering ? "exit" : "view",
});
