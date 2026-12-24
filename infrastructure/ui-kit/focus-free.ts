/**
 * Whether a control that went away (Undo, an answer button) may hand focus
 * on. Only when nothing else has it: focus on the page body or nowhere, as
 * after its own button vanished. Someone typing in another note keeps their
 * place.
 */
export const focusIsFree = (active: Readonly<{ tagName: string }> | null): boolean =>
  active === null || active.tagName === "BODY";

/** Focus `target` only if focus is free (see `focusIsFree`). */
export const focusIfFree = (target: HTMLElement | null | undefined): void => {
  if (target && focusIsFree(document.activeElement)) target.focus();
};
