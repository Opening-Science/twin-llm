"use client";

import { useId } from "react";

import {
  UNCHECKED_ANSWERS_COPY,
  UNCHECKED_ANSWERS_TITLE,
  type UncheckedAnswers,
} from "./unchecked-answers";

/**
 * Answers without a source (`unchecked-answers.ts`): in the ask menu, two
 * radio buttons, Withhold and Show with a warning, each with what
 * it does in one line.
 */

const CHOICES: readonly UncheckedAnswers[] = ["withhold", "show"];

export const UncheckedAnswersPanel = ({
  choice,
  onChange,
}: Readonly<{
  choice: UncheckedAnswers;
  onChange: (choice: UncheckedAnswers) => void;
}>) => {
  const name = useId();
  return (
    <div className="ask-menu-panel">
      <fieldset className="flex flex-col gap-3 text-sm">
        <legend className="sr-only">{UNCHECKED_ANSWERS_TITLE}</legend>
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
    </div>
  );
};
