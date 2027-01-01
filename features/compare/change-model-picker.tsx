"use client";

import { type FormEvent, useId, useState } from "react";

import { Button } from "@/infrastructure/ui-kit/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/infrastructure/ui-kit/popover";
import { cn } from "@/infrastructure/ui";

import {
  ASK,
  ASK_ANOTHER_MODEL,
  CHANGE_MODEL,
  type ModelChoice,
  type ModelChoices,
} from "./change-model";
import { READS_IMAGES } from "./chat-modes";

/**
 * "Change model" beside "Try again": a small panel with the column's models
 * as one list of radios inside it (no native select, whose menu covered the
 * panel; design system, "Popups"), its own model chosen, and "Ask", which runs the same
 * question on the chosen one in this column. Radix moves focus into the
 * panel and back to the button, and Escape closes it.
 */

const optionText = (choice: ModelChoice): string =>
  choice.note === null ? choice.name : `${choice.name}, ${choice.note}`;

/** Whether "Ask" may run: another model than the column's, one that can be chosen. */
export const mayAsk = (choices: ModelChoices, picked: string): boolean =>
  picked !== choices.current &&
  choices.choices.some((choice) => choice.id === picked && choice.note === null);

/**
 * The model that takes the focus when the panel opens: the column's own when
 * it can be chosen, else the first that can, else none. Radix would focus the
 * first one that can be chosen, so with the third current the first arrow
 * press started from the top.
 */
export const openFocusId = (choices: ModelChoices): string | null =>
  choices.choices.find((choice) => choice.id === choices.current && choice.note === null)
    ?.id ??
  choices.choices.find((choice) => choice.note === null)?.id ??
  null;

type OpenChoice = Readonly<{
  value: string;
  focus: (options?: FocusOptions) => void;
  scrollIntoView: (options?: ScrollIntoViewOptions) => void;
}>;

/**
 * Focuses the model the panel opens on, and scrolls it into view a frame
 * later. When the panel opens, Radix has not placed it yet: the list has no
 * height limit and nothing to scroll, so a model near the end of a long list
 * stayed out of sight on a short window. Returns whether a model took the focus.
 */
export const focusOpenChoice = (
  radios: readonly OpenChoice[],
  id: string | null,
  nextFrame: (run: () => void) => void,
): boolean => {
  const radio = radios.find((input) => input.value === id);
  if (radio === undefined) return false;
  radio.focus({ preventScroll: true });
  nextFrame(() => radio.scrollIntoView({ block: "nearest" }));
  return true;
};

/**
 * The panel's inside, on its own so a test can draw it open: the heading, the
 * column's models as radios with its own model chosen, and "Ask".
 */
export const ChangeModelForm = ({
  choices,
  picked,
  headingId,
  onPick,
  onSubmit,
}: Readonly<{
  choices: ModelChoices;
  picked: string;
  headingId: string;
  onPick: (modelId: string) => void;
  onSubmit: (event: FormEvent) => void;
}>) => {
  const groupName = useId();
  return (
    <form onSubmit={onSubmit} className="flex min-h-0 flex-col gap-2 text-sm">
      <p id={headingId} className="shrink-0 font-medium">
        {ASK_ANOTHER_MODEL}
      </p>
      {/* The wrapper scrolls, not the fieldset: Chrome does not clip a fieldset's overflow. */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <fieldset className="flex min-w-0 flex-col">
          <legend className="text-muted-foreground pb-1 text-xs">{choices.label}</legend>
          {choices.choices.map((choice) => (
            <label
              key={choice.id}
              className={cn(
                "hover:bg-muted flex items-start gap-2 rounded px-1.5 py-1",
                choice.note !== null && "text-muted-foreground cursor-not-allowed",
              )}
            >
              <input
                type="radio"
                name={groupName}
                value={choice.id}
                className="accent-foreground mt-1"
                checked={choice.id === picked}
                disabled={choice.note !== null}
                onChange={() => onPick(choice.id)}
              />
              <span className="min-w-0 flex-1">
                {optionText(choice)}
                {choice.readsImages ? (
                  <span className="text-caption text-muted-foreground block">
                    {READS_IMAGES}
                  </span>
                ) : null}
              </span>
            </label>
          ))}
        </fieldset>
      </div>
      <Button
        type="submit"
        size="sm"
        variant="primary"
        className="shrink-0 self-start"
        disabled={!mayAsk(choices, picked)}
      >
        {ASK}
      </Button>
    </form>
  );
};

export const ChangeModelPicker = ({
  choices,
  onChange,
}: Readonly<{
  choices: ModelChoices;
  onChange: (modelId: string) => void;
}>) => {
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
      <PopoverContent
        aria-labelledby={headingId}
        onOpenAutoFocus={(event) => {
          const radios = [
            ...(event.currentTarget as HTMLElement).querySelectorAll<HTMLInputElement>(
              'input[type="radio"]',
            ),
          ];
          if (
            focusOpenChoice(radios, openFocusId(choices), (run) => {
              requestAnimationFrame(run);
            })
          )
            event.preventDefault();
        }}
        collisionPadding={16}
        className="flex max-h-[min(var(--radix-popover-content-available-height),36rem)] w-72 max-w-[calc(100vw-2rem)] flex-col p-3"
      >
        <ChangeModelForm
          choices={choices}
          picked={picked}
          headingId={headingId}
          onPick={setPicked}
          onSubmit={submit}
        />
      </PopoverContent>
    </Popover>
  );
};
