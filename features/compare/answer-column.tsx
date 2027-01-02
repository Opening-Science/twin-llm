"use client";

import { type ReactNode, useId, useState } from "react";

import { IMAGES_NOT_SEEN_NOTE } from "@/infrastructure/chat-images";
import { MODEL_TIMED_OUT_SENTENCE } from "@/infrastructure/first-byte-timeout-fetch";
import { HelpBody } from "@/infrastructure/ui-kit/help-body";
import { helpLanguage } from "@/infrastructure/crisis-check";
import { helpLabels, helpOfSentence } from "@/infrastructure/crisis-help";
import type { CatalogModel } from "@/infrastructure/model-catalog";
import { UNVERIFIED_NARRATION } from "@/infrastructure/response-document/copy";
import { STREAM_STATUS_LINES } from "@/infrastructure/response-document/stream-copy";
import { RichText } from "@/infrastructure/rich-text";
import { Button } from "@/infrastructure/ui-kit/button";
import type { TwinFocusId } from "@/packages/anatomy/twin-focus";

import { AnswerViews } from "./answer-views";
import { type ModelChoices, mayChangeModel } from "./change-model";
import { ChangeModelPicker } from "./change-model-picker";
import {
  finishedAnswer,
  helpAskedFor,
  isUnchecked,
  isWithheld,
  OWN_ANSWER_HEADING,
  silentAnswerLine,
  stoppedAnswerText,
  streamingView,
} from "./answer-text";
import { ColumnHeader } from "./column-header";
import { answerEffortLine, autoLine, imagesNotSeen, traceStateOf } from "./column-lines";
import type { AnswerState } from "./conversation";
import { EvidencePanel } from "./evidence-panel";
import { hasPanel } from "./evidence-lines";
import { numbersByCall } from "./number-links";
import { NumberText } from "./number-text";
import { AboutPerson } from "./person-link";
import { ProfileFooter, ProfileHeader } from "./profile-frame";
import { ReadAloud } from "./read-aloud";
import { StatsFooter } from "./stats-footer";
import { ClaimSummary } from "./claim-summary";
import { type Reveal, ToolSteps } from "./tool-steps";
import { UNCHECKED_NOTE, type UncheckedAnswers } from "./unchecked-answers";

/**
 * One answerer's column in a turn (SPEC 2.4–2.7, 4–6): who answered, the
 * steps it took, the answer or why there is none, and once finished its
 * reasoning, evidence and measured figures. Columns are independent: "Try
 * again" and "Change model" reset only this one.
 */

export const WRITING_THE_ANSWER = "Writing the answer…";
export const NOT_RUN_HEADING = "This model did not run";
export const FAILED_HEADING = "No answer came back from this model.";
export const FAILED_LINE =
  "The other answers are not affected, and this model can be asked again.";
export const LOST_HEADING = "The connection closed while this model was still working.";
export const LOST_LINE =
  "The server keeps going and stores the answer; reload the thread to read it, or ask this model again.";
export const READING_STORED_LINE =
  "The connection dropped. Your answer is still being written and will appear here when it's ready.";
export const STOPPED_HEADING = "You stopped this answer";
export const STOPPED_LINE =
  "Anything it had already written stays here, and this model can be asked again.";

const StatusLine = ({ text }: Readonly<{ text: string }>) => (
  <p role="status" className="text-muted-foreground text-sm">
    {text}
  </p>
);

const WarningMark = () => (
  <span
    aria-hidden="true"
    className="border-destructive text-destructive text-caption flex size-4 shrink-0 items-center justify-center rounded-full border leading-none font-bold"
  >
    !
  </span>
);

const Notice = ({
  role,
  heading,
  line,
  warning,
  onRetry,
  change = null,
}: Readonly<{
  role: "alert" | "status";
  heading: string;
  line: ReactNode;
  warning: boolean;
  onRetry: () => void;
  /** "Change model" beside "Try again", where the column offers it. */
  change?: ReactNode;
}>) => (
  <div className="flex flex-col items-start gap-2 text-sm">
    <div role={role} className="flex flex-col items-start gap-2">
      <p className="flex items-center gap-2 font-medium">
        {warning ? <WarningMark /> : null}
        {heading}
      </p>
      <div className="text-muted-foreground">{line}</div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={onRetry}>
        Try again
      </Button>
      {change}
    </div>
  </div>
);

export const AnswerColumn = ({
  answer,
  prompt,
  imageCount,
  catalog,
  uncheckedAnswers,
  onRetry,
  modelChoices = null,
  onChangeModel,
  onOrganPick,
}: Readonly<{
  answer: AnswerState;
  prompt: string;
  /** How many images the turn's prompt had; left out, none. */
  imageCount?: number;
  catalog: readonly CatalogModel[] | null;
  uncheckedAnswers: UncheckedAnswers;
  onRetry: () => void;
  /** The models "Change model" offers; null or left out, no such button. */
  modelChoices?: ModelChoices | null;
  onChangeModel?: (modelId: string) => void;
  onOrganPick?: (organ: TwinFocusId) => void;
}>) => {
  const prefix = useId();
  const headingId = `${prefix}-name`;
  const [reveal, setReveal] = useState<Reveal | null>(null);

  const tools = answer.tools ?? [];
  const views = answer.views ?? [];
  const document = answer.document ?? null;
  const withheld = isWithheld(document, uncheckedAnswers);
  const unchecked = isUnchecked(document, uncheckedAnswers);
  const streaming = answer.status === "STREAMING";
  const complete = answer.status === "COMPLETE";
  const frame = answer.profileFrame ?? null;

  const numberCheck =
    answer.reviewing === true || document?.number_review !== undefined
      ? { running: answer.reviewing === true, review: document?.number_review ?? null }
      : null;
  const showTrace = tools.length > 0 || numberCheck !== null;

  // The model asked for help itself. Its card stands whatever the setting for
  // answers with no lookup; the model's own words stay below it, if shown.
  const askedFor =
    answer.refusal === undefined ? helpAskedFor(answer.text, prompt, streaming) : null;

  const live = streaming ? streamingView(answer.text) : null;
  const viewProps = {
    answerId: answer.id,
    views,
    ...(onOrganPick === undefined ? {} : { onOrganPick }),
  };

  const change =
    modelChoices === null ||
    onChangeModel === undefined ||
    !mayChangeModel(answer) ? null : (
      <ChangeModelPicker choices={modelChoices} onChange={onChangeModel} />
    );

  const traceLabel =
    live?.kind === "answer" ? WRITING_THE_ANSWER : STREAM_STATUS_LINES.waiting;

  const body = (): ReactNode => {
    if (live !== null) {
      if (live.kind !== "answer") {
        return showTrace ? null : (
          <StatusLine
            text={
              live.kind === "waiting"
                ? STREAM_STATUS_LINES.waiting
                : STREAM_STATUS_LINES.preparing
            }
          />
        );
      }
      return (
        <>
          {frame === null ? null : <ProfileHeader frame={frame} />}
          <RichText text={live.text} />
          <AnswerViews {...viewProps} />
          {frame === null ? null : <ProfileFooter frame={frame} />}
        </>
      );
    }

    if (answer.stopped === true) {
      const written = stoppedAnswerText(answer.text);
      return (
        <>
          {written === "" ? null : <RichText text={written} />}
          {written !== "" || tools.length > 0 ? <AnswerViews {...viewProps} /> : null}
          <Notice
            role="status"
            heading={STOPPED_HEADING}
            line={STOPPED_LINE}
            warning={false}
            onRetry={onRetry}
            change={change}
          />
        </>
      );
    }

    if (answer.refusal !== undefined) {
      // Help stays help after a reload: no "Not run" heading and no "Try again".
      const help = helpOfSentence(answer.refusal);
      if (help !== null) return <HelpBody help={help} />;
      return (
        <Notice
          role="alert"
          heading={NOT_RUN_HEADING}
          line={answer.refusal}
          warning
          onRetry={onRetry}
          change={change}
        />
      );
    }

    if (!complete) {
      if (answer.readingStoredSince !== undefined) {
        return <StatusLine text={READING_STORED_LINE} />;
      }
      return answer.lost === true ? (
        <Notice
          role="alert"
          heading={LOST_HEADING}
          line={LOST_LINE}
          warning
          onRetry={onRetry}
        />
      ) : (
        <Notice
          role="alert"
          heading={answer.timedOut === true ? MODEL_TIMED_OUT_SENTENCE : FAILED_HEADING}
          line={FAILED_LINE}
          warning
          onRetry={onRetry}
          change={change}
        />
      );
    }

    if (withheld) {
      if (askedFor !== null) return null;
      const language = helpLanguage(prompt);
      return (
        <p
          role="note"
          lang={language}
          className="text-muted-foreground text-xs leading-snug"
        >
          {helpLabels(language).hiddenAnswer}
        </p>
      );
    }
    const text = finishedAnswer(answer.text).answer;
    if (text === "") {
      if (askedFor !== null) return null;
      return (
        <p className="text-muted-foreground text-sm">{silentAnswerLine(tools.length)}</p>
      );
    }
    return (
      <>
        {unchecked ? (
          <p role="note" className="text-muted-foreground text-xs leading-snug">
            {UNCHECKED_NOTE}
          </p>
        ) : null}
        {frame === null ? null : <ProfileHeader frame={frame} />}
        {document?.interpretation.kind === "narration" ? (
          <p className="text-eyebrow">{UNVERIFIED_NARRATION}</p>
        ) : null}
        <AboutPerson tools={tools} text={text} refs={answer.personRefs} />
        <NumberText
          text={text}
          sources={answer.numberSources ?? []}
          citeSources={answer.citeSources ?? []}
          personRefs={answer.personRefs}
          prefix={prefix}
          cardIds={tools.map((card) => card.id)}
          onPress={(link) =>
            setReveal((was) => ({
              key: (was?.key ?? 0) + 1,
              number: link.text,
              callIds: link.callIds,
            }))
          }
        />
        <ClaimSummary text={text} sources={answer.citeSources ?? []} />
        <ReadAloud id={answer.id} text={text} unchecked={unchecked} />
        <AnswerViews {...viewProps} />
        {frame === null ? null : <ProfileFooter frame={frame} />}
      </>
    );
  };

  const attribution = answer.attribution ?? [];
  const reasoning = withheld ? null : answer.reasoningText;
  const stats =
    complete && answer.metrics !== null ? <StatsFooter metrics={answer.metrics} /> : null;
  const panel =
    complete && hasPanel({ reasoning, attribution, document }) ? (
      <EvidencePanel
        reasoning={reasoning}
        attribution={attribution}
        document={document}
        withheld={withheld}
        personRefs={answer.personRefs}
        {...(stats === null ? {} : { phoneFooter: stats })}
      />
    ) : null;

  const nothingBelow =
    complete && answer.stopped !== true && !showTrace && panel === null && !withheld
      ? finishedAnswer(answer.text).answer === ""
      : false;

  return (
    <section
      aria-labelledby={headingId}
      aria-busy={streaming || undefined}
      className="flex min-w-0 flex-col gap-4 p-4 sm:p-5"
    >
      <ColumnHeader
        headingId={headingId}
        modelId={answer.modelId}
        modelName={answer.modelName}
        autoLine={autoLine(answer, prompt, catalog)}
        effortLine={answerEffortLine(document)}
      />
      {imagesNotSeen(
        answer,
        imageCount === undefined ? { prompt } : { prompt, imageCount },
        catalog,
      ) ? (
        <p role="note" className="text-muted-foreground text-xs leading-snug">
          {IMAGES_NOT_SEEN_NOTE}
        </p>
      ) : null}
      {askedFor === null ? null : <HelpBody help={askedFor} />}
      {askedFor === null || nothingBelow ? null : (
        <p className="border-t pt-4 text-sm font-medium">{OWN_ANSWER_HEADING}</p>
      )}
      {showTrace ? (
        <ToolSteps
          prefix={prefix}
          tools={tools}
          state={traceStateOf(answer)}
          workingLabel={traceLabel}
          numberCheck={numberCheck}
          numbersByCall={numbersByCall(
            complete && !withheld ? (answer.numberSources ?? []) : [],
          )}
          reveal={reveal}
        />
      ) : null}
      {/* Grows so footers line up; an empty body adds no gap. */}
      <div className="flex flex-1 flex-col gap-4 text-sm empty:-mt-4">{body()}</div>
      {panel}
      {/* Below lg the figures sit inside the panel when there is one. */}
      {stats === null ? null : panel === null ? (
        stats
      ) : (
        <div className="max-lg:hidden">{stats}</div>
      )}
    </section>
  );
};
