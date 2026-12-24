"use client";

import { useEffect, useId, useState } from "react";

import { cn } from "@/infrastructure/ui";

import {
  parseSuggestions,
  type SuggestedQuestion,
  type Suggestions,
} from "./suggestion-send";

/**
 * Up to five suggested questions over the prompt box of an empty thread
 * (SPEC 7.6), read from this app's own route. A chip writes its short
 * question into the box and nothing is sent. A failed read shows nothing.
 * Below lg the first two show, and More shows the rest (docs/phone-view.md).
 */

/** How many suggestions a phone shows before More. */
export const PHONE_SUGGESTIONS = 2;

const useSuggestions = (subjectRef: string | undefined): Suggestions | null => {
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  useEffect(() => {
    let cancelled = false;
    const query =
      subjectRef === undefined ? "" : `?subject=${encodeURIComponent(subjectRef)}`;
    void fetch(`/api/chat/suggestions${query}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((value: unknown) => {
        if (!cancelled) setSuggestions(parseSuggestions(value));
      })
      .catch(() => {
        if (!cancelled) setSuggestions(null);
      });
    return () => {
      cancelled = true;
    };
  }, [subjectRef]);
  return suggestions;
};

export const SuggestionChips = ({
  subjectRef,
  onPick,
  onSubject,
}: Readonly<{
  subjectRef?: string;
  onPick: (question: SuggestedQuestion) => void;
  /** The synthetic subject the chips are about, or null when they name none. */
  onSubject?: (subjectRef: string | null) => void;
}>) => {
  const suggestions = useSuggestions(subjectRef);
  const [more, setMore] = useState(false);
  const groupId = useId();
  const named = suggestions?.subjectRef ?? null;
  useEffect(() => {
    onSubject?.(named);
  }, [named, onSubject]);
  if (suggestions === null || suggestions.questions.length === 0) return null;
  return (
    <div className="mb-2 flex flex-col gap-1.5">
      {suggestions.heading === "" &&
      suggestions.questions.length <= PHONE_SUGGESTIONS ? null : (
        <div className="flex items-baseline justify-between gap-3 px-1">
          {suggestions.heading === "" ? null : (
            <p id="suggested-questions-heading" className="text-eyebrow">
              {/* The full heading would wrap beside the button on a phone. */}
              <span className="lg:hidden">Suggested</span>
              <span className="max-lg:hidden">{suggestions.heading}</span>
            </p>
          )}
          {suggestions.questions.length > PHONE_SUGGESTIONS ? (
            <button
              type="button"
              aria-expanded={more}
              aria-controls={groupId}
              onClick={() => setMore((was) => !was)}
              className="suggestion-more text-foreground ml-auto min-h-11 px-2 text-xs font-medium lg:hidden"
            >
              {more ? "Fewer" : "More"}
            </button>
          ) : null}
        </div>
      )}
      <div
        id={groupId}
        role="group"
        aria-label="Suggested questions"
        className="flex flex-wrap gap-1.5"
      >
        {suggestions.questions.map((question, index) => (
          <button
            key={question.label}
            type="button"
            onClick={() => onPick(question)}
            className={cn(
              "border-input hover:bg-muted text-foreground rounded-full border px-3 py-1 text-left text-xs transition-colors max-lg:min-h-9 max-lg:text-sm",
              index >= PHONE_SUGGESTIONS && !more && "max-lg:hidden",
            )}
          >
            {question.label}
          </button>
        ))}
      </div>
    </div>
  );
};
