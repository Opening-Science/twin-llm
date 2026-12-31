"use client";

import { useEffect, useRef } from "react";

import type { HealthMap } from "@/packages/health-map/shape";

import {
  addedWords,
  DAILY_QUESTIONS,
  type DailyQuestion,
  type PathStepView,
  questionSteps,
} from "./daily-questions";
import { answerDrawing, hasArrow, shortAmount } from "./drawing";
import { ARROW_WORDS, MapDrawing } from "./map-drawing";
import {
  CONFIDENCE_WORDS,
  lineStyle,
  NEXT_LABEL,
  nextWords,
  sizeDetail,
  sourceHref,
  SUGGESTED_WORDS,
} from "./map-screen-model";

/**
 * The health map's answer: five everyday questions beside the answer from lg,
 * in one row that scrolls sideways on a phone. The answer leads in a sentence
 * or two, then a drawing of just the links it rests on, with each amount on
 * its line. The links follow in words. Each figure is said once: the amount in
 * the drawing, what it was compared with in the step. Dates and sources are
 * one tap away.
 */

const Sources = ({ step }: Readonly<{ step: PathStepView }>) =>
  step.link.sources.map((source, index) => {
    const href = sourceHref(source.ref);
    return (
      <span key={source.ref}>
        {index > 0 ? ", " : null}
        {href === null ? (
          source.label
        ) : (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2"
          >
            {source.label}
          </a>
        )}
      </span>
    );
  });

const Step = ({ step }: Readonly<{ step: PathStepView }>) => (
  <li className="answer-first-step" data-style={lineStyle(step.link)}>
    <div className="flex flex-col gap-2">
      <h3 className="text-title">
        {step.from.label}
        {hasArrow(step.link) ? (
          <>
            <span aria-hidden="true" className="text-muted-foreground">
              {" → "}
            </span>
            <span className="sr-only"> then </span>
          </>
        ) : (
          <span className="text-muted-foreground"> and </span>
        )}
        {step.to.label}
      </h3>
      {step.link.accepted ? null : (
        <p>
          <span className="health-map-tag">{SUGGESTED_WORDS}</span>
        </p>
      )}
      <p className="text-interface">{step.why}</p>
      <p className="text-muted-foreground text-interface first-letter:uppercase">
        {[sizeDetail(step.link), CONFIDENCE_WORDS[step.link.confidence.level]]
          .filter((part) => part !== null)
          .join(" · ")}
      </p>
    </div>
    {step.next === null ? null : (
      <div className="answer-first-next">
        <p className="text-muted-foreground text-caption">{NEXT_LABEL}</p>
        <p className="text-interface">{nextWords(step.next)}</p>
      </div>
    )}
    <details className="answer-first-source">
      <summary>Where this comes from</summary>
      <p>
        {[step.kindWords, addedWords(step.from), addedWords(step.to)]
          .filter((part) => part !== null)
          .join(" · ")}
      </p>
      <p>{step.sure}</p>
      <p>{step.dates}</p>
      <p>
        Source: <Sources step={step} />
      </p>
    </details>
  </li>
);

export const AnswerFirst = ({
  map,
  question,
  onQuestion,
}: Readonly<{
  map: HealthMap;
  question: DailyQuestion;
  onQuestion: (question: DailyQuestion) => void;
}>) => {
  const row = useRef<HTMLDivElement>(null);
  // On a phone the row scrolls: keep the chosen question in sight, also when
  // the address opened it. Only the row moves, never the page.
  useEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (row.current === null || chosen === null || chosen === undefined) return;
    const { left, width } = chosen.getBoundingClientRect();
    const frame = row.current.getBoundingClientRect();
    row.current.scrollLeft += left + width / 2 - (frame.left + frame.width / 2);
  }, [question.id]);
  const steps = questionSteps(map, question);
  const dots = [
    ...new Map(
      steps.flatMap((step) => [step.from, step.to]).map((dot) => [dot.id, dot]),
    ).values(),
  ];
  const drawing = answerDrawing(
    dots,
    steps.map((step) => step.link),
  );
  return (
    <section aria-labelledby="answer-first-question" className="answer-first surface">
      <div
        ref={row}
        role="group"
        aria-label="Questions"
        className="answer-first-questions"
      >
        {DAILY_QUESTIONS.map((each) => (
          <button
            key={each.id}
            type="button"
            aria-pressed={each.id === question.id}
            onClick={() => onQuestion(each)}
            className="answer-first-question"
          >
            {each.question}
          </button>
        ))}
      </div>
      <div className="answer-first-body">
        {/* The chosen question is marked beside it; this names the answer for screen readers. */}
        <h2 id="answer-first-question" className="sr-only">
          {question.question}
        </h2>
        <p className="answer-first-answer" aria-live="polite">
          {question.answer}
        </p>
        {steps.length === 0 ? (
          <p className="text-muted-foreground text-interface">
            No link on the map answers this yet.
          </p>
        ) : (
          <figure className="answer-first-figure">
            <MapDrawing
              drawing={drawing}
              on={new Set(steps.map((step) => step.link.id))}
              className="answer-first-drawing"
              label={`The links behind this answer: ${steps
                .map((step) => {
                  const amount = shortAmount(step.link);
                  return `${step.from.label} and ${step.to.label}${amount === null ? "" : `, ${amount}`}`;
                })
                .join("; ")}`}
            />
            {drawing.links.some((each) => each.arrow) ? (
              <figcaption className="text-muted-foreground text-caption text-balance">
                {ARROW_WORDS}
              </figcaption>
            ) : null}
          </figure>
        )}
        <ol
          aria-label="The links behind this answer"
          className="answer-first-path"
          data-steps={steps.length}
        >
          {steps.map((step) => (
            <Step key={step.link.id} step={step} />
          ))}
        </ol>
      </div>
    </section>
  );
};
