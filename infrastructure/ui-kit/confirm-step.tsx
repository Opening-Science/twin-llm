"use client";

import { type KeyboardEvent, useEffect, useRef } from "react";

import { Button, buttonClassName } from "./button";

/** The words for turning on a riskier choice (Settings, live lookups). */
export const TURN_ON = { confirm: "Turn on", cancel: "Keep it off" } as const;

/**
 * The one explicit step before a riskier or lasting change: turning on a
 * source or a live lookup, or unlinking a wearable. The question in words,
 * the action and the way out, each place with its own words. Focus moves to
 * the action; Escape cancels.
 */
export const ConfirmStep = ({
  text,
  confirmLabel,
  cancelLabel,
  busy = false,
  onConfirm,
  onCancel,
}: Readonly<{
  text: string;
  confirmLabel: string;
  cancelLabel: string;
  /** While the request runs: both buttons wait, so a second tap does nothing. */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}>) => {
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => confirm.current?.focus(), []);
  const escape = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape" && !busy) onCancel();
  };
  return (
    <div
      role="group"
      aria-label="Confirm this change"
      className="bg-muted rounded-md p-3 text-xs leading-relaxed"
    >
      <p>{text}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          ref={confirm}
          type="button"
          disabled={busy}
          onClick={onConfirm}
          onKeyDown={escape}
          className={buttonClassName({ variant: "primary", size: "sm" })}
        >
          {confirmLabel}
        </button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={onCancel}
          onKeyDown={escape}
        >
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
};
