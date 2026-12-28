"use client";

import { useEffect, useRef } from "react";

import { cn } from "@/infrastructure/ui";
import { Button } from "@/infrastructure/ui-kit/button";

import {
  STARTER_STEPS,
  STARTER_WAIT_COPY,
  type StarterWait,
  type StepState,
  stepState,
} from "./starter-progress";

/**
 * The last Get started step while the model writes the first questions: the
 * three steps in order with the one now running, how long it has taken, and
 * the model's reasoning as it streams, when it gives any. Only the step's
 * name is announced, once when it changes: the seconds and the reasoning
 * change too often to be read out.
 */
export const StarterWaitView = ({
  wait,
  elapsedMs,
  onSkip,
}: Readonly<{
  wait: StarterWait;
  elapsedMs: number;
  onSkip: () => void;
}>) => {
  const reasoningRef = useRef<HTMLPreElement>(null);

  // Keep the newest reasoning in view as it grows.
  useEffect(() => {
    const box = reasoningRef.current;
    if (box !== null) box.scrollTop = box.scrollHeight;
  }, [wait.reasoning]);

  const current = STARTER_STEPS.find((step) => step.id === wait.step);

  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="sr-only">
        {current === undefined ? "" : `${current.label}…`}
      </p>
      <ol className="flex flex-col gap-2">
        {STARTER_STEPS.map((step) => {
          const state = stepState(step.id, wait.step);
          return (
            <li
              key={step.id}
              data-state={state}
              className={cn(
                "flex items-center gap-2.5 text-sm",
                state === "next" && "text-muted-foreground",
              )}
            >
              <StepMark state={state} />
              <span>
                {step.label}
                {state === "now" ? "…" : ""}
              </span>
              {state === "now" && (
                <span
                  aria-hidden
                  className="metric text-muted-foreground ml-auto text-xs"
                >
                  {STARTER_WAIT_COPY.waited(elapsedMs)}
                </span>
              )}
              {state === "done" && <span className="sr-only">(done)</span>}
            </li>
          );
        })}
      </ol>

      {wait.reasoning === "" ? (
        wait.step === "writing" && (
          <p className="text-muted-foreground text-sm">{STARTER_WAIT_COPY.thinking}</p>
        )
      ) : (
        <section
          aria-label={STARTER_WAIT_COPY.reasoningHeading}
          className="flex flex-col gap-1"
        >
          <h2 className="text-muted-foreground text-xs font-medium">
            {STARTER_WAIT_COPY.reasoningHeading}
          </h2>
          <pre
            ref={reasoningRef}
            tabIndex={0}
            className="bg-muted text-muted-foreground max-h-40 overflow-y-auto rounded-md px-3 py-2 font-sans text-xs leading-relaxed whitespace-pre-wrap"
          >
            {wait.reasoning}
          </pre>
          <p className="text-muted-foreground text-xs">
            {STARTER_WAIT_COPY.reasoningNote}
          </p>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button size="sm" variant="secondary" onClick={onSkip}>
          {STARTER_WAIT_COPY.skip}
        </Button>
        <span className="text-muted-foreground text-xs">
          {STARTER_WAIT_COPY.skipHint}
        </span>
      </div>
    </div>
  );
};

const StepMark = ({ state }: Readonly<{ state: StepState }>) => (
  <span
    aria-hidden
    className={cn(
      "text-caption flex size-4 shrink-0 items-center justify-center rounded-full leading-none",
      state === "done" && "bg-foreground text-background",
      state === "now" && "border-foreground border-2 motion-safe:animate-pulse",
      state === "next" && "border-muted-foreground border",
    )}
  >
    {state === "done" ? "✓" : null}
  </span>
);

/** Under the fixed questions when the model ran out of time: it may be ready now. */
export const StarterTimedOut = ({ onRetry }: Readonly<{ onRetry: () => void }>) => (
  <div role="status" className="flex flex-col items-start gap-2">
    <p className="text-sm leading-relaxed">{STARTER_WAIT_COPY.timedOut}</p>
    <Button size="sm" variant="secondary" onClick={onRetry}>
      {STARTER_WAIT_COPY.tryAgain}
    </Button>
  </div>
);
