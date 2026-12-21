"use client";

import { type FormEvent, useId, useState } from "react";

import { Button } from "@/infrastructure/ui-kit/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/infrastructure/ui-kit/popover";

import {
  ASK,
  ASK_ANOTHER_MODEL,
  CHANGE_MODEL,
  type ModelChoice,
  type ModelChoices,
} from "./change-model";

/**
 * "Change model" beside "Try again": a small panel with the column's models
 * as one select, its own model chosen, and "Ask", which runs the same
 * question on the chosen one in this column. Radix moves focus into the
 * panel and back to the button, and Escape closes it.
 */

const optionText = (choice: ModelChoice): string =>
  choice.note === null ? choice.name : `${choice.name}, ${choice.note}`;

/** Whether "Ask" may run: another model than the column's, one that can be chosen. */
export const mayAsk = (choices: ModelChoices, picked: string): boolean =>
  picked !== choices.current &&
  choices.choices.some((choice) => choice.id === picked && choice.note === null);

export const ChangeModelPicker = ({
  choices,
  onChange,
}: Readonly<{
  choices: ModelChoices;
  onChange: (modelId: string) => void;
}>) => {
  const selectId = useId();
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(choices.current);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!mayAsk(choices, picked)) return;
    setOpen(false);
    onChange(picked);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setPicked(choices.current);
      }}
    >
      <PopoverTrigger asChild>
        <Button size="sm">{CHANGE_MODEL}</Button>
      </PopoverTrigger>
      <PopoverContent aria-labelledby={headingId} className="w-64 p-3">
        <form onSubmit={submit} className="flex flex-col gap-2 text-sm">
          <p id={headingId} className="font-medium">
            {ASK_ANOTHER_MODEL}
          </p>
          <label htmlFor={selectId} className="text-muted-foreground text-xs">
            {choices.label}
          </label>
          <select
            id={selectId}
            value={picked}
            onChange={(event) => setPicked(event.target.value)}
            className="border-input bg-background text-foreground w-full truncate rounded-md border px-1.5 py-1 text-sm"
          >
            {choices.choices.map((choice) => (
              <option key={choice.id} value={choice.id} disabled={choice.note !== null}>
                {optionText(choice)}
              </option>
            ))}
          </select>
          <Button
            type="submit"
            size="sm"
            variant="primary"
            className="self-start"
            disabled={!mayAsk(choices, picked)}
          >
            {ASK}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
};
