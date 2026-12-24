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
 * How the two answers look. Before something that deletes, the way out is
 * the clear button and the deletion is quieter, in the colour Delete skill
 * has; turning a choice on keeps the action as the clear button. Both stay
 * the same size.
 */
export const answerLooks = (
  destroys: boolean,
): Readonly<{ confirm: string; cancel: string }> =>
  destroys
    ? {
        confirm: buttonClassName({
          variant: "ghost",
          size: "sm",
          className: "text-destructive hover:text-destructive/80",
        }),
        cancel: buttonClassName({ variant: "primary", size: "sm" }),
      }
    : {
        confirm: buttonClassName({ variant: "primary", size: "sm" }),
        cancel: buttonClassName({ variant: "ghost", size: "sm" }),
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
    group.current?.querySelector<HTMLElement>("[data-first-focus]")?.focus();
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
      className="bg-muted rounded-md p-3 text-xs leading-relaxed"
    >
      <p id={questionId}>{text}</p>
      <div className="mt-2 flex flex-wrap gap-2">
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
