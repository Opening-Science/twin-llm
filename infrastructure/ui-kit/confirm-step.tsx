"use client";

import { type KeyboardEvent, type RefObject, useEffect, useId, useRef } from "react";

import { buttonClassName } from "./button";
import { focusIfFree } from "./focus-free";

/** The words for turning on a riskier choice (Settings, live lookups). */
export const TURN_ON = { confirm: "Turn on", cancel: "Keep it off" } as const;

/**
 * Which button takes focus when the step opens. Before something that
 * deletes, it is the way out, so holding or pressing Enter twice never
 * deletes unread; turning a choice on may focus the action.
 */
export const firstFocus = (destroys: boolean): "confirm" | "cancel" =>
  destroys ? "cancel" : "confirm";

/**
 * How the two answers look. Both are real buttons of one size, filling their
 * row or stacked at full width, with the inner corners smaller than the
 * box's. Before something that deletes, the way out is the filled button and
 * the deletion is red with a thin outline, so it still reads as a button and
 * its edge lines up with the question. Turning a choice on keeps the action
 * filled and the way out outlined.
 */
// Every answer has a border, transparent on the filled one, so both are the
// same height.
const ANSWER =
  "min-h-9 flex-1 basis-36 rounded-md border px-3 py-2 text-center pointer-coarse:min-h-11";
const FILLED = `${ANSWER} border-transparent`;

export const answerLooks = (
  destroys: boolean,
): Readonly<{ confirm: string; cancel: string }> =>
  destroys
    ? {
        confirm: buttonClassName({
          variant: "secondary",
          size: "md",
          className: `${ANSWER} border-destructive/60 text-destructive hover:bg-destructive/10`,
        }),
        cancel: buttonClassName({ variant: "primary", size: "md", className: FILLED }),
      }
    : {
        confirm: buttonClassName({ variant: "primary", size: "md", className: FILLED }),
        cancel: buttonClassName({ variant: "secondary", size: "md", className: ANSWER }),
      };

/**
 * A press that may run once per opening of the step: a second Enter or a
 * double click before the parent has re-rendered does nothing.
 */
export const createOnce = (): ((run: () => void) => boolean) => {
  let used = false;
  return (run) => {
    if (used) return false;
    used = true;
    run();
    return true;
  };
};

/**
 * The one explicit step before a riskier or lasting change: turning on a
 * source or a live lookup, or unlinking a wearable. The question in words,
 * the action and the way out, each place with its own words. The group is
 * named by its question; Escape or the way out closes it and gives focus
 * back to the button that opened it (`returnFocus`).
 */
export const ConfirmStep = ({
  text,
  confirmLabel,
  cancelLabel,
  destroys = false,
  busy = false,
  returnFocus,
  onConfirm,
  onCancel,
}: Readonly<{
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  /** The action deletes something: focus starts on the way out. */
  destroys?: boolean;
  /** While the request runs: both buttons wait, so a second tap does nothing. */
  busy?: boolean;
  /** The button that opened the step, focused again after the way out. */
  returnFocus?: RefObject<HTMLElement | null>;
  onConfirm: () => void;
  onCancel: () => void;
}>) => {
  const questionId = useId();
  const group = useRef<HTMLDivElement>(null);
  const once = useRef(createOnce());
  useEffect(() => {
    const box = group.current;
    if (box === null) return;
    // Focus without the browser's own scroll, which stops once the button
    // shows; then bring the whole question in, 16 px clear of the edge
    // (scroll-my-4), with no motion when reduced motion is asked for.
    box.querySelector<HTMLElement>("[data-first-focus]")?.focus({ preventScroll: true });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, []);
  const cancel = () => {
    if (busy) return;
    onCancel();
    // After the parent has closed the step and the button is enabled again.
    requestAnimationFrame(() => focusIfFree(returnFocus?.current));
  };
  const escape = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape") cancel();
  };
  const focus = firstFocus(destroys);
  const looks = answerLooks(destroys);
  return (
    <div
      ref={group}
      role="group"
      aria-labelledby={questionId}
      className="bg-muted scroll-my-4 rounded-lg p-4 text-sm leading-relaxed lg:text-xs"
    >
      <p id={questionId}>{text}</p>
      {/* Each answer starts at 9rem and grows: side by side from 296 px,
          stacked at full width below, at most 24rem as a pair. No container
          query, so a parent that sizes to its content still gives the box
          the width of its words. */}
      <div className="mt-3 flex max-w-sm flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          data-first-focus={focus === "confirm" ? "" : undefined}
          onClick={() => once.current(onConfirm)}
          onKeyDown={escape}
          className={looks.confirm}
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          data-first-focus={focus === "cancel" ? "" : undefined}
          onClick={cancel}
          onKeyDown={escape}
          className={looks.cancel}
        >
          {cancelLabel}
        </button>
      </div>
    </div>
  );
};
