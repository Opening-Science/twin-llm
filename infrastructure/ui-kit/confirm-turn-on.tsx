"use client";

import { type KeyboardEvent, useEffect, useRef } from "react";

import { Button, buttonClassName } from "./button";

/** The explicit step before a riskier choice; focus moves to it and Escape cancels. */
export const ConfirmTurnOn = ({
  text,
  onConfirm,
  onCancel,
}: Readonly<{ text: string; onConfirm: () => void; onCancel: () => void }>) => {
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => confirm.current?.focus(), []);
  const escape = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape") onCancel();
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
          onClick={onConfirm}
          onKeyDown={escape}
          className={buttonClassName({ variant: "primary", size: "sm" })}
        >
          Turn on
        </button>
        <Button size="sm" variant="ghost" onClick={onCancel} onKeyDown={escape}>
          Keep it off
        </Button>
      </div>
    </div>
  );
};
