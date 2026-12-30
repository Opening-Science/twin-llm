"use client";

import { useId } from "react";

import {
  EFFORT_COPY,
  EFFORT_LEVELS,
  type EffortLevel,
} from "@/infrastructure/chat-effort";
import { cn } from "@/infrastructure/ui";

/**
 * Effort (SPEC 7.5): in the ask menu, a native range input over the five steps, so arrows, Home and End and the screen reader come free.
 * The stop labels under it are decorative; the input's value text is the
 * step's name and its description the step's line.
 */

export const EffortPanel = ({
  effort,
  onChange,
}: Readonly<{
  effort: EffortLevel;
  onChange: (effort: EffortLevel) => void;
}>) => {
  const inputId = useId();
  const lineId = useId();
  const copy = EFFORT_COPY[effort];
  const index = EFFORT_LEVELS.indexOf(effort);
  return (
    <div className="ask-menu-panel">
      <label htmlFor={inputId} className="text-sm">
        <span className="sr-only">Effort</span>
        <span className={cn("font-medium", effort === "ultra" && "effort-ultra-text")}>
          {copy.label}
        </span>
      </label>
      <input
        id={inputId}
        type="range"
        min={0}
        max={EFFORT_LEVELS.length - 1}
        step={1}
        value={index}
        aria-valuetext={copy.label}
        aria-describedby={lineId}
        onChange={(event) => {
          const next = EFFORT_LEVELS[Number(event.target.value)];
          if (next !== undefined) onChange(next);
        }}
        className="accent-foreground mt-3 w-full"
      />
      {/* Stops under the thumb centres: the thumb is about 1rem wide. */}
      <div aria-hidden="true" className="text-caption relative mx-2 mt-1 h-4">
        {EFFORT_LEVELS.map((level, at) => (
          <span
            key={level}
            className={cn(
              "text-muted-foreground absolute -translate-x-1/2 whitespace-nowrap",
              level === effort && "text-foreground font-medium",
            )}
            style={{ left: `${String((at / (EFFORT_LEVELS.length - 1)) * 100)}%` }}
          >
            {EFFORT_COPY[level].label}
          </span>
        ))}
      </div>
      <p id={lineId} className="text-muted-foreground mt-3 text-xs leading-snug">
        {copy.line}
      </p>
    </div>
  );
};
