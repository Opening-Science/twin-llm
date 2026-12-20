"use client";

import { type ReactNode, useMemo, useState } from "react";

import { imagesNotKeptLabel } from "@/infrastructure/chat-images";
import type { CatalogModel } from "@/infrastructure/model-catalog";
import { cn } from "@/infrastructure/ui";
import type { TwinFocusId } from "@/packages/anatomy/twin-focus";

import { AnswerColumn } from "./answer-column";
import { changedModel, columnModelChoices } from "./change-model";
import type { ModeContext } from "./chat-modes";
import type { PickedModel, TurnState } from "./conversation";
import { imageSource } from "./image-attach";
import { ImageViewer } from "./image-viewer";
import { enlargeLabel, openViewer, type ViewerState } from "./image-viewer-model";
import { displayText, pageHeading } from "./screen-rules";
import type { UncheckedAnswers } from "./unchecked-answers";

/**
 * The conversation itself (SPEC 3.1, 3.2, 11): an ordered list of turns,
 * each the person's bubble then one card of answer columns, with the twin
 * card as an item where it was opened, then the twin-note draft and the
 * turn-level error. The page frame (Outputs panel grid, sticky prompt bar)
 * is the screen's.
 */

const NO_IDS: readonly string[] = Object.freeze([]);

/** Columns side by side from the large breakpoint: one, two or three. */
const GRID: Readonly<Record<number, string>> = {
  1: "lg:grid-cols-1",
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
};

export const PromptBubble = ({ turn }: Readonly<{ turn: TurnState }>) => (
  <div className="bg-muted ml-auto flex max-w-[85%] flex-col gap-1.5 rounded-2xl rounded-br-md px-4 py-2.5 sm:max-w-[70%]">
    {turn.scheduled === true || turn.skill ? (
      <div className="flex flex-wrap gap-1.5">
        {turn.scheduled === true ? <span className="skill-chip">Scheduled</span> : null}
        {turn.skill ? (
          <span className="skill-chip">
            <span className="sr-only">sent with the skill </span>/{turn.skill}
          </span>
        ) : null}
      </div>
    ) : null}
    <TurnImages turn={turn} />
    {displayText(turn) === "" ? null : (
      <p className="text-[15px] leading-relaxed break-words whitespace-pre-wrap">
        {displayText(turn)}
      </p>
    )}
  </div>
);

/**
 * The prompt's images: small pictures while this tab still holds them, else
 * (a saved thread, after a reload) how many there were, since none is kept.
 */
const TurnImages = ({ turn }: Readonly<{ turn: TurnState }>) => {
  const [viewer, setViewer] = useState<ViewerState>(null);
  const images = turn.images ?? [];
  if (images.length > 0) {
    return (
      <>
        <ul aria-label="Images sent with this prompt" className="flex flex-wrap gap-1.5">
          {images.map((image, index) => (
            <li key={`${String(index)}-${image.data.slice(-16)}`}>
              <button
                type="button"
                aria-label={enlargeLabel(index)}
                onClick={() => setViewer(openViewer(index, images.length))}
                className="focus-visible:outline-ring block cursor-zoom-in rounded-md focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {/* A data URL held in memory; next/image would add nothing here. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageSource(image)}
                  alt=""
                  className="border-border size-16 rounded-md border object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
        <ImageViewer
          sources={images.map(imageSource)}
          state={viewer}
          onChange={setViewer}
        />
      </>
    );
  }
  const count = turn.imageCount ?? 0;
  return count > 0 ? (
    <p className="text-muted-foreground text-xs">{imagesNotKeptLabel(count)}</p>
  ) : null;
};

const TurnItem = ({
  turn,
  index,
  catalog,
  modeContext,
  uncheckedAnswers,
  onRetry,
  onChangeModel,
  onOrganPick,
}: Readonly<{
  turn: TurnState;
  index: number;
  catalog: readonly CatalogModel[] | null;
  modeContext: ModeContext | null;
  uncheckedAnswers: UncheckedAnswers;
  onRetry: (answerId: string) => void;
  onChangeModel?: (answerId: string, model: PickedModel) => void;
  onOrganPick?: (organ: TwinFocusId) => void;
}>) => (
  <li className="flex flex-col gap-4">
    <h2 className="sr-only">Prompt {String(index + 1)}</h2>
    <PromptBubble turn={turn} />
    <div
      className={cn(
        "surface divide-border grid grid-cols-1 divide-y overflow-hidden lg:divide-x lg:divide-y-0",
        GRID[Math.min(Math.max(turn.answers.length, 1), 3)],
      )}
    >
      {turn.answers.map((answer) => (
        <AnswerColumn
          key={answer.id}
          answer={answer}
          prompt={turn.prompt}
          {...(turn.imageCount === undefined ? {} : { imageCount: turn.imageCount })}
          catalog={catalog}
          uncheckedAnswers={uncheckedAnswers}
          onRetry={() => onRetry(answer.id)}
          modelChoices={
            onChangeModel === undefined
              ? null
              : columnModelChoices(turn, answer, modeContext)
          }
          onChangeModel={(modelId) => {
            const model =
              modeContext === null
                ? null
                : changedModel(modelId, modeContext, turn.prompt, turn.answers.length);
            if (model !== null) onChangeModel?.(answer.id, model);
          }}
          {...(onOrganPick === undefined ? {} : { onOrganPick })}
        />
      ))}
    </div>
  </li>
);

export const ConversationView = ({
  turns,
  catalog,
  uncheckedAnswers,
  twinAt,
  twinCard,
  banner,
  compactCard,
  error,
  onRetry,
  incognito = false,
  localModelIds = NO_IDS,
  onChangeModel,
  onOrganPick,
}: Readonly<{
  turns: readonly TurnState[];
  catalog: readonly CatalogModel[] | null;
  uncheckedAnswers: UncheckedAnswers;
  /** The twin card sits after this many turns; null when closed. */
  twinAt: number | null;
  twinCard: ReactNode;
  /** The incognito banner, above the answers once there are some. */
  banner: ReactNode;
  compactCard: ReactNode;
  error: string | null;
  onRetry: (answerId: string) => void;
  /** Whether the chat is incognito, so "Change model" offers only models on this machine. */
  incognito?: boolean;
  localModelIds?: readonly string[];
  /** "Change model" on an answer that did not finish; left out, not offered. */
  onChangeModel?: (answerId: string, model: PickedModel) => void;
  onOrganPick?: (organ: TwinFocusId) => void;
}>) => {
  const modeContext = useMemo<ModeContext | null>(
    () => (catalog === null ? null : { catalog, incognito, localModelIds }),
    [catalog, incognito, localModelIds],
  );
  const twinItem =
    twinAt === null ? null : (
      <li key="twin-card" className="flex flex-col">
        {twinCard}
      </li>
    );
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <h1 className="sr-only">{pageHeading(turns)}</h1>
      {banner}
      <ol aria-label="Answers in this thread" className="flex flex-col gap-10">
        {turns.flatMap((turn, index) => [
          ...(twinAt === index ? [twinItem] : []),
          <TurnItem
            key={turn.id}
            turn={turn}
            index={index}
            catalog={catalog}
            modeContext={modeContext}
            uncheckedAnswers={uncheckedAnswers}
            onRetry={onRetry}
            {...(onChangeModel === undefined ? {} : { onChangeModel })}
            {...(onOrganPick === undefined ? {} : { onOrganPick })}
          />,
        ])}
        {twinAt !== null && twinAt >= turns.length ? twinItem : null}
      </ol>
      {compactCard}
      {error === null ? null : (
        <p role="alert" className="text-destructive text-center text-sm">
          {error}
        </p>
      )}
    </div>
  );
};
