"use client";

import { useState } from "react";

import { type LiveSource, liveLookupConfirmText } from "./live-sources";
import { ConfirmStep, TURN_ON } from "./ui-kit/confirm-step";
import { Switch } from "./ui-kit/switch";

/**
 * The switch for one live lookup, the same in Settings, Customize ·
 * Connectors and Get started: turning it on first asks, in words, what goes
 * where, and changes nothing until "Turn on"; turning it off needs no question.
 */
export const LiveLookupSwitch = ({
  source,
  on,
  disabled = false,
  stateLabel,
  inRow = false,
  onChange,
}: Readonly<{
  source: LiveSource;
  on: boolean;
  /** While a save runs (or saving isn't possible): "Turn on" waits too. */
  disabled?: boolean;
  /** Words beside the switch, such as "Lookups on"; the question opens below both. */
  stateLabel?: string;
  /**
   * In a two-column grid row (text, then switch): the switch takes the second
   * column and the question opens across both, under the text.
   */
  inRow?: boolean;
  onChange: (on: boolean) => void;
}>) => {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className={inRow ? "contents" : "flex w-full flex-col items-start gap-2"}>
      <span className="flex items-center gap-2 text-sm">
        <Switch
          checked={on}
          disabled={disabled || confirming}
          label={`Live ${source.label} lookups`}
          onChange={(next) => {
            if (next) setConfirming(true);
            else onChange(false);
          }}
        />
        {stateLabel}
      </span>
      {confirming ? (
        <div className={inRow ? "col-span-2 w-full" : "w-full"}>
          <ConfirmStep
            text={liveLookupConfirmText(source)}
            confirmLabel={TURN_ON.confirm}
            cancelLabel={TURN_ON.cancel}
            busy={disabled}
            onConfirm={() => {
              setConfirming(false);
              onChange(true);
            }}
            onCancel={() => setConfirming(false)}
          />
        </div>
      ) : null}
    </div>
  );
};
