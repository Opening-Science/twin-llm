"use client";

import { useId } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/infrastructure/ui-kit/popover";
import { cn } from "@/infrastructure/ui";

import {
  UNCHECKED_ANSWERS_COPY,
  UNCHECKED_ANSWERS_TITLE,
  type UncheckedAnswers,
} from "./unchecked-answers";

/**
 * Answers with no lookup (`unchecked-answers.ts`): a pill naming the choice
 * opens two radio buttons, Withhold and Show with a warning, each with what
 * it does in one line.
 */

const PILL =
  "border-input hover:bg-muted text-foreground inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";

const CHOICES: readonly UncheckedAnswers[] = ["withhold", "show"];

const PILL_WORDS: Readonly<Record<UncheckedAnswers, string>> = {
  withhold: "No lookup: withhold",
  show: "No lookup: show",
};

export const UncheckedAnswersPicker = ({
  choice,
  onChange,
  disabled = false,
  container,
}: Readonly<{
  choice: UncheckedAnswers;
  onChange: (choice: UncheckedAnswers) => void;
  disabled?: boolean;
  /** Where the panel is drawn; inside the phone's ask sheet, the sheet itself. */
  container?: HTMLElement | null;
}>) => {
  const name = useId();
  return (
    <Popover>
      <PopoverTrigger
        className={cn(PILL, choice === "show" && "border-foreground/40")}
        disabled={disabled}
        aria-label={`${UNCHECKED_ANSWERS_TITLE}: ${UNCHECKED_ANSWERS_COPY[choice].label}`}
      >
        {PILL_WORDS[choice]}
      </PopoverTrigger>
      <PopoverContent
        side="top"
        className="w-80 max-w-[calc(100vw-2rem)] p-4"
        container={container}
      >
        <fieldset className="flex flex-col gap-3 text-sm">
          <legend className="mb-2 font-medium">{UNCHECKED_ANSWERS_TITLE}</legend>
          {CHOICES.map((each) => (
            <div key={each} className="flex items-start gap-2">
              <input
                id={`${name}-${each}`}
                type="radio"
                name={name}
                value={each}
                checked={choice === each}
                onChange={() => onChange(each)}
                aria-describedby={`${name}-${each}-line`}
                className="accent-foreground mt-1"
              />
              <div className="flex flex-col gap-0.5">
                <label htmlFor={`${name}-${each}`} className="cursor-pointer font-medium">
                  {UNCHECKED_ANSWERS_COPY[each].label}
                </label>
                <p
                  id={`${name}-${each}-line`}
                  className="text-muted-foreground text-xs leading-snug"
                >
                  {UNCHECKED_ANSWERS_COPY[each].line}
                </p>
              </div>
            </div>
          ))}
        </fieldset>
      </PopoverContent>
    </Popover>
  );
};
