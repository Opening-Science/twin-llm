"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { Command } from "@/features/commands/registry";
import { CompactDraftCard } from "@/features/memory/compact-draft-card";
import { useCompactNote } from "@/features/memory/use-compact-note";
import type { CatalogModel } from "@/infrastructure/model-catalog";
import { cn } from "@/infrastructure/ui";
import type { UiState } from "@/infrastructure/ui-context";
import type { TwinFocusId } from "@/packages/anatomy/twin-focus";

import { isUnchecked } from "./answer-text";
import type { ChatSettings, PromptSourceFacts, TurnState } from "./conversation";
import { ConversationView } from "./conversation-view";
import { listsNoSpecialist } from "./chat-modes";
import { EmptyState, IncognitoBanner } from "./empty-state";
import { HelpCard } from "./help-card";
import { outputEntriesOf, OutputsPanel, useOutputsMode } from "./outputs-panel";
import { PersonLinksProvider } from "./person-link";
import { PromptBar } from "./prompt-bar";
import { prepareCrisisCheck } from "./prepare-crisis-check";
import { lastTurnEffort, lastTurnModelIds } from "./screen-rules";
import { threadSubject, TwinCard, type TwinCardFocus } from "./twin-card";
import {
  closeTwinCard,
  type SpokenAnswer,
  type SpokenTurn,
  twinTurnOf,
} from "./spoken-turn";
import { SpokenTurnReader } from "./spoken-turn-reader";
import {
  DEFAULT_UNCHECKED_ANSWERS,
  type UncheckedAnswers,
  uncheckedAnswersCookie,
} from "./unchecked-answers";
import { useConversation } from "./use-conversation";
import { VoiceProvider } from "./voice-context";

/**
 * The side-by-side screen (SPEC 1–3), for a new chat and a saved thread
 * alike: the conversation, the Outputs panel beside it from the extra-large
 * breakpoint once any answer drew a view, and the prompt bar sticky at the
 * bottom.
 */

export type CompareScreenProps = Readonly<
  {
    catalog: readonly CatalogModel[] | null;
    threadId?: string;
    initialTurns?: readonly TurnState[];
    skills: readonly Command[];
    sourceFacts: PromptSourceFacts;
    incognito?: boolean;
    localModelIds?: readonly string[];
    initialDraft?: string;
    subjectRef?: string;
    /** The stored choice for answers without a source, read from its cookie. */
    uncheckedAnswers?: UncheckedAnswers;
    /** Starts an empty chat in place; a saved thread goes to `/` instead. */
    onNewChat?: () => void;
    /** Opens with the cursor in the prompt, after the help card's New chat. */
    startInPrompt?: boolean;
  } & ChatSettings
>;

const NO_TURNS: readonly TurnState[] = Object.freeze([]);
const NO_IDS: readonly string[] = Object.freeze([]);

/**
 * A saved answer that looked nothing up came from the server without its
 * words while such answers were withheld: showing them needs a fresh read.
 */
const loadedWithoutWords = (turns: readonly TurnState[]): boolean =>
  turns.some((turn) =>
    turn.answers.some((answer) => isUnchecked(answer.document, "show")),
  );

export const CompareScreen = ({
  catalog,
  threadId,
  initialTurns = NO_TURNS,
  skills,
  sourceFacts,
  incognito = false,
  localModelIds = NO_IDS,
  initialDraft,
  subjectRef,
  uncheckedAnswers: storedUnchecked = DEFAULT_UNCHECKED_ANSWERS,
  dataMode,
  bodyLoopConfigured,
  onNewChat,
  startInPrompt = false,
}: CompareScreenProps) => {
  const router = useRouter();
  const [uncheckedAnswers, setUncheckedAnswers] =
    useState<UncheckedAnswers>(storedUnchecked);
  const chooseUnchecked = (choice: UncheckedAnswers) => {
    document.cookie = uncheckedAnswersCookie(choice);
    setUncheckedAnswers(choice);
    // The thread page is keyed on the choice, so the fresh read remounts it.
    if (
      choice === "show" &&
      storedUnchecked === "withhold" &&
      loadedWithoutWords(initialTurns)
    ) {
      router.refresh();
    }
  };
  useEffect(() => prepareCrisisCheck(), []);
  const [outputsMode, setOutputsMode] = useOutputsMode();
  const [enlargedId, setEnlargedId] = useState<string | null>(null);
  const [organ, setOrgan] = useState<TwinFocusId | null>(null);
  const uiOf = (current: readonly TurnState[], twinOpen: boolean): UiState => {
    const views = outputEntriesOf(current).map((entry) => entry.view);
    return {
      outputsOpen: views.length > 0 && outputsMode === "open",
      twinOpen,
      organ,
      largeView: views.find((view) => view.id === enlargedId) ?? null,
      views,
    };
  };
  const conversation = useConversation({
    threadId: threadId ?? null,
    initialTurns,
    incognito,
    uncheckedAnswers,
    uiOf,
  });
  const { turns, twinAt, help } = conversation;
  const entries = outputEntriesOf(turns);
  const compact = useCompactNote(conversation.threadId, incognito);

  const hasPanel = entries.length > 0;
  const enlarged =
    hasPanel &&
    outputsMode === "open" &&
    entries.some((entry) => entry.view.id === enlargedId);
  const empty = turns.length === 0 && twinAt === null && help === null;
  const pickOrgan = (picked: TwinFocusId) => setOrgan(picked);
  // A typed follow-up in a synthetic thread stays about the person the
  // thread asked about (the last prompt naming one), as the twin card does.
  const threadPersonRef =
    dataMode === "synthetic"
      ? threadSubject(
          dataMode,
          turns.map((turn) => turn.prompt),
        ).personRef
      : undefined;
  // The turn asked aloud, so its answer is read back; a typed turn clears it.
  const [spoken, setSpoken] = useState<SpokenTurn | null>(null);
  const [twinTurn, setTwinTurn] = useState<TwinCardFocus | null>(null);
  // A spoken answer turns the open twin to its organ. A closed twin opens for it,
  // unless the answer drew its own body twin.
  const followSpoken = (answer: SpokenAnswer) => {
    const focus = twinTurnOf(answer);
    if (focus === null) return;
    if (twinAt === null && answer.shownFocus !== null) return;
    conversation.openTwin();
    setTwinTurn({ id: focus, at: Date.now() });
  };

  return (
    <VoiceProvider>
      <SpokenTurnReader
        turns={turns}
        spoken={spoken}
        uncheckedAnswers={uncheckedAnswers}
        onAnswer={followSpoken}
      />
      <div className="compare-page">
        {/* The answers and the Outputs panel name a person the same way. */}
        <PersonLinksProvider dataMode={dataMode} turns={turns} incognito={incognito}>
          <div
            className={cn(
              "mx-auto w-full flex-1 px-(--page-gutter) pt-(--page-block) pb-6",
              "max-w-[calc(var(--page-wide)+2*var(--page-gutter))]",
              hasPanel &&
                (enlarged
                  ? "xl:grid xl:max-w-[calc(var(--page-wide)+31.5rem+2*var(--page-gutter))] xl:grid-cols-[minmax(0,1fr)_30rem] xl:items-start xl:gap-6"
                  : "xl:grid xl:max-w-[calc(var(--page-wide)+19.5rem+2*var(--page-gutter))] xl:grid-cols-[minmax(0,1fr)_18rem] xl:items-start xl:gap-6"),
            )}
          >
            {hasPanel ? (
              // The cell runs the whole thread's height, so the panel inside can
              // stick in view as the thread scrolls (`.compare-outputs-panel`).
              <div className="xl:col-start-2 xl:row-start-1 xl:self-stretch">
                <OutputsPanel
                  entries={entries}
                  mode={outputsMode}
                  onMode={setOutputsMode}
                  enlargedId={enlargedId}
                  onEnlarge={setEnlargedId}
                  onOrganPick={pickOrgan}
                />
              </div>
            ) : null}
            <div className="min-w-0 xl:col-start-1 xl:row-start-1">
              {empty ? (
                <EmptyState
                  incognito={incognito}
                  showToggle={threadId === undefined}
                  noSpecialists={listsNoSpecialist(catalog)}
                />
              ) : (
                <ConversationView
                  turns={turns}
                  catalog={catalog}
                  uncheckedAnswers={uncheckedAnswers}
                  twinAt={twinAt}
                  twinCard={
                    <TwinCard
                      threadId={conversation.threadId}
                      dataMode={dataMode}
                      bodyLoopConfigured={bodyLoopConfigured}
                      prompts={turns.map((turn) => turn.prompt)}
                      onClose={() => closeTwinCard(conversation.closeTwin, setTwinTurn)}
                      onOrganPick={pickOrgan}
                      focus={twinTurn}
                    />
                  }
                  banner={incognito ? <IncognitoBanner /> : null}
                  compactCard={
                    compact.card === null ? null : (
                      <CompactDraftCard
                        state={compact.card}
                        onSaved={compact.saved}
                        onClose={compact.close}
                      />
                    )
                  }
                  error={conversation.error}
                  onRetry={conversation.retry}
                  incognito={incognito}
                  localModelIds={localModelIds}
                  onChangeModel={conversation.changeModel}
                  onOrganPick={pickOrgan}
                />
              )}
              {help === null ? null : (
                <div className={turns.length === 0 ? undefined : "mt-6"}>
                  <HelpCard
                    key={help.shown}
                    help={help.help}
                    stays={help.staying !== null}
                    aloud={spoken !== null}
                    onNewChat={onNewChat ?? (() => router.push("/"))}
                  />
                </div>
              )}
              {empty && conversation.error !== null ? (
                <p role="alert" className="text-destructive mt-6 text-center text-sm">
                  {conversation.error}
                </p>
              ) : null}
            </div>
          </div>
        </PersonLinksProvider>
        <div
          className={cn(
            "bg-background/80 z-10 px-(--page-gutter) pb-3 backdrop-blur",
            // Pinned once a chat has started. On the empty page it follows the
            // subtitle from lg, so a narrow window never draws it over that text
            // (#1122); on a phone it stays pinned, so the suggestions opened with
            // "More" never push it out of view.
            // With only the twin open the suggestions are still in this area, too tall to
            // pin over the card, so it follows the card until the first question.
            empty
              ? "max-lg:sticky max-lg:bottom-0"
              : turns.length === 0
                ? undefined
                : "sticky bottom-0",
            hasPanel &&
              (enlarged ? "xl:pr-[calc(30rem+3rem)]" : "xl:pr-[calc(18rem+3rem)]"),
          )}
        >
          <div className="mx-auto w-full max-w-(--page-wide)">
            <PromptBar
              catalog={catalog}
              incognito={incognito}
              localModelIds={localModelIds}
              skills={skills}
              sourceFacts={sourceFacts}
              {...(initialDraft === undefined ? {} : { initialDraft })}
              {...(subjectRef === undefined ? {} : { subjectRef })}
              {...(threadPersonRef === undefined
                ? {}
                : { threadSubjectRef: threadPersonRef })}
              synthetic={dataMode === "synthetic"}
              lastTurnModelIds={lastTurnModelIds(initialTurns)}
              initialEffort={lastTurnEffort(initialTurns)}
              startFocused={startInPrompt}
              showSuggestions={turns.length === 0 && help === null}
              sending={conversation.sending}
              streaming={conversation.streaming}
              uncheckedAnswers={uncheckedAnswers}
              onUncheckedAnswers={chooseUnchecked}
              onHelp={(prompt, language) => {
                if (!conversation.showHelpFor(prompt)) return false;
                setSpoken(language === null ? null : { index: turns.length, language });
                return true;
              }}
              onSend={(send) => {
                setSpoken(
                  send.spoken === undefined
                    ? null
                    : { index: turns.length, language: send.spoken },
                );
                void conversation.send(send);
              }}
              onStop={conversation.stop}
              onTwin={conversation.openTwin}
              onCompact={compact.open}
            />
          </div>
        </div>
      </div>
    </VoiceProvider>
  );
};
