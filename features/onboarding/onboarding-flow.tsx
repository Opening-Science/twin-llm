"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useReducer, useRef, useState } from "react";

import { helpNeeded } from "@/infrastructure/crisis-check";
import { helpOfSentence, helpSentence } from "@/infrastructure/crisis-help";
import { choicesFromStored } from "@/infrastructure/feature-switches";
import type { ServicesSetUp } from "@/infrastructure/feature-switch-view";
import type { KnowledgeSourceId } from "@/infrastructure/knowledge-sources";
import { Button } from "@/infrastructure/ui-kit/button";
import { cn } from "@/infrastructure/ui";
import { Card } from "@/infrastructure/ui-kit/card";
import { HelpBody } from "@/infrastructure/ui-kit/help-body";

import { type ConnectGroup, type SourceAvailability, skipConnect } from "./connect-rows";
import { dataModeSentence, interestHint, type ResidencyConfig } from "./data-residency";
import { saveOnboardingAnswers, skipOnboarding } from "./onboarding-actions";
import { ProgressDots } from "./onboarding-parts";
import { createFlowSaver } from "./onboarding-save";
import {
  ConnectStep,
  FeaturesStep,
  PurposeStep,
  ResidencyStep,
} from "./onboarding-step-views";
import {
  canContinue,
  isLastStep,
  MAX_INTEREST_LENGTH,
  moveStep,
  ONBOARDING_STEPS,
  openingStep,
  shownSteps,
  type OnboardingAnswers,
  onboardingReducer,
  purposeNote,
  type OnboardingStepId,
  stepLabel,
} from "./onboarding-steps";
import { answerOrSentence } from "./server-answer";
import {
  nextStarterWait,
  parseStarterEvent,
  type StarterEvent,
  STARTER_WAIT_LIMIT_MS,
  STARTER_WAIT_START,
  type StarterWait,
  takeLines,
} from "./starter-progress";
import { fallbackStarters, type StarterResult } from "./starter-questions";
import { StarterTimedOut, StarterWaitView } from "./starter-wait-view";

/**
 * The first-run card at /start: one question per step, dots for progress,
 * Back / Skip / Continue at the bottom.
 *
 * Answers are saved on every move, so leaving for a vendor sign-in and coming
 * back resumes on the same step. Finishing, skipping the whole setup, or
 * picking a starter question marks the flow done, and the home page stops
 * sending this person here.
 *
 * Opening the thread is the route's to wire (`onStartThread`): it needs the
 * chat's turn creation, which this feature may not import.
 */

export type StartThreadResult =
  Readonly<{ ok: true; threadId: string }> | Readonly<{ ok: false; error: string }>;

type Copy = Readonly<{ heading: string; subtitle: string }>;

const STEP_COPY: Readonly<Record<OnboardingStepId, Copy>> = {
  purpose: {
    heading: "What brings you here?",
    subtitle: "Pick any that fit. TwinLLM is a research tool, not a clinic.",
  },
  connect: {
    heading: "Connect your data",
    subtitle: "Link the sources you want answers to draw on. All of it is optional.",
  },
  sources: {
    heading: "Choose your features",
    subtitle:
      "Open a group to turn its features on or off. Each line says what a feature does and when something leaves this machine.",
  },
  residency: {
    heading: "Where your data goes",
    subtitle:
      "What stays on this computer and what leaves it, as TwinLLM is set up here.",
  },
  explore: {
    heading: "What do you want to explore?",
    subtitle: "A sentence is enough. We'll suggest a first question.",
  },
};

const PICK_COPY: Readonly<Record<StarterResult["source"], Copy>> = {
  model: {
    heading: "Pick a first question",
    subtitle: "Suggested by the configured model from your answers.",
  },
  fallback: {
    heading: "Pick a first question",
    subtitle: "A few places to start, chosen for your role.",
  },
};

type ExplorePhase =
  | Readonly<{ phase: "ask" }>
  | Readonly<{ phase: "thinking"; wait: StarterWait; startedAt: number }>
  | Readonly<{ phase: "pick"; result: StarterResult }>;

/**
 * Reads the streamed answer (`starter-progress.ts`), handing each step and
 * piece of reasoning to `onEvent`, and returns the result; null when the
 * request failed, was stopped or ended without one.
 */
const fetchStarters = async (
  answers: OnboardingAnswers,
  signal: AbortSignal,
  onEvent: (event: StarterEvent) => void,
): Promise<StarterResult | null> => {
  try {
    const res = await fetch("/api/onboarding/starters", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roles: answers.roles,
        dataChoice: answers.dataChoice,
        interest: answers.interest,
      }),
      signal,
    });
    if (!res.ok || res.body === null) return null;
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let result: StarterResult | null = null;
    for (;;) {
      const { value, done } = await reader.read();
      const { lines, rest } = takeLines(done ? `${buffer}\n` : buffer + value);
      buffer = rest;
      for (const line of lines) {
        const event = parseStarterEvent(line);
        if (event === null) continue;
        if (event.type === "result") result = event.result;
        else onEvent(event);
      }
      if (done) return result;
    }
  } catch {
    return null;
  }
};

export const OnboardingFlow = ({
  initialAnswers,
  initialStep,
  connectGroups,
  sourceAvailability,
  setUp,
  residency,
  demo,
  appMode = false,
  onStartThread,
}: {
  readonly initialAnswers: OnboardingAnswers;
  readonly initialStep: number;
  readonly connectGroups: readonly ConnectGroup[];
  readonly sourceAvailability: Readonly<Record<KnowledgeSourceId, SourceAvailability>>;
  /** Whether what voice, statistics and the specialists need is set up here. */
  readonly setUp: ServicesSetUp;
  readonly residency: ResidencyConfig;
  /** Whether synthetic people are loaded, so the demo cohort can be chosen (#477). */
  readonly demo: boolean;
  /** The Mac app's server (`TWINLLM_APP=1`). */
  readonly appMode?: boolean;
  readonly onStartThread: (question: string) => Promise<StartThreadResult>;
}) => {
  const router = useRouter();
  // A step with nothing left to do is passed over (plans/ecosystem.md, "Set up once").
  const skip: readonly OnboardingStepId[] = useMemo(
    () => (skipConnect(connectGroups) ? ["connect"] : []),
    [connectGroups],
  );
  const [state, dispatch] = useReducer(
    onboardingReducer,
    { step: initialStep, answers: initialAnswers },
    (initial) => ({ ...initial, step: openingStep(initial.step, skip) }),
  );
  const [explore, setExplore] = useState<ExplorePhase>({ phase: "ask" });
  const [ownQuestion, setOwnQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  /** The starter request now running, so Skip and the time limit can stop it. */
  const starterRun = useRef<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Runs this page's saves in order, each with the switches it last knew. */
  const [saveInOrder] = useState(() => createFlowSaver(initialAnswers));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const interestId = useId();
  const interestHintId = useId();
  const ownId = useId();

  const stepId = ONBOARDING_STEPS[state.step];
  const copy =
    stepId === "explore" && explore.phase === "pick"
      ? PICK_COPY[explore.result.source]
      : STEP_COPY[stepId];

  // A new step moves focus to its heading, so a screen reader hears the question.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [state.step, explore.phase]);

  /**
   * Typed words that say someone may be in danger are neither saved nor sent
   * to a model: the interest is emptied and help is shown in their place.
   */
  const stoppedForHelp = (typed: string): boolean => {
    const help = helpNeeded(typed);
    if (help === null) return false;
    if (typed === state.answers.interest) {
      dispatch({ type: "set-interest", interest: "" });
    }
    setError(helpSentence(help));
    return true;
  };

  const persist = async (step: number, complete: boolean): Promise<boolean> => {
    const { answers } = state;
    if (stoppedForHelp(answers.interest)) return false;
    const result = await answerOrSentence(() =>
      saveInOrder(answers, (loaded) =>
        saveOnboardingAnswers({ answers, loaded, step, complete }),
      ),
    );
    if (!result.ok) setError(result.error);
    return result.ok;
  };

  const move = (direction: "next" | "back") => {
    setError(null);
    const target = moveStep(state.step, direction === "next" ? 1 : -1, skip);
    dispatch({ type: direction, skip });
    void persist(target, false);
  };

  const finishHome = async () => {
    setBusy(true);
    setError(null);
    const saved = await persist(state.step, true);
    if (!saved) {
      setBusy(false);
      return;
    }
    router.push("/");
  };

  const skipSetup = async () => {
    setBusy(true);
    setError(null);
    const result = await answerOrSentence(skipOnboarding);
    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      return;
    }
    router.push("/");
  };

  const askForStarters = async () => {
    setError(null);
    if (stoppedForHelp(state.answers.interest)) return;
    starterRun.current?.abort();
    const run = new AbortController();
    starterRun.current = run;
    const startedAt = Date.now();
    setNow(startedAt);
    setExplore({ phase: "thinking", wait: STARTER_WAIT_START, startedAt });
    void persist(state.step, false);
    let timedOut = false;
    const limit = setTimeout(() => {
      timedOut = true;
      run.abort();
    }, STARTER_WAIT_LIMIT_MS);
    const result = await fetchStarters(state.answers, run.signal, (event) => {
      if (run.signal.aborted) return;
      setExplore((phase) =>
        phase.phase === "thinking"
          ? { ...phase, wait: nextStarterWait(phase.wait, event) }
          : phase,
      );
    });
    clearTimeout(limit);
    // Skipped, or a newer request took over: that one sets the phase.
    if (starterRun.current !== run || (run.signal.aborted && !timedOut)) return;
    starterRun.current = null;
    // The route already falls back on any model trouble; this covers the
    // request itself failing or running past the limit, with the same fixed
    // starters.
    setExplore({
      phase: "pick",
      result: result ?? {
        questions: fallbackStarters(state.answers),
        source: "fallback",
        ...(timedOut ? { timedOut: true as const } : {}),
      },
    });
  };

  /** Stop waiting for the model and pick from the fixed starters. */
  const skipStarters = () => {
    starterRun.current?.abort();
    starterRun.current = null;
    setExplore({
      phase: "pick",
      result: { questions: fallbackStarters(state.answers), source: "fallback" },
    });
  };

  // Stop a running request when the page goes away.
  useEffect(() => () => starterRun.current?.abort(), []);

  const startThread = async (question: string) => {
    const prompt = question.trim();
    if (!prompt || stoppedForHelp(prompt)) return;
    setBusy(true);
    setError(null);
    await persist(state.step, false);
    const result = await answerOrSentence(() => onStartThread(prompt));
    if (!result.ok) {
      setError(result.error);
      setBusy(false);
      return;
    }
    router.push(`/t/${result.threadId}`);
  };

  const onContinue = () => {
    if (stepId === "explore") {
      void askForStarters();
      return;
    }
    move("next");
  };

  const onBack = () => {
    if (stepId === "explore" && explore.phase !== "ask") {
      setError(null);
      setExplore({ phase: "ask" });
      return;
    }
    move("back");
  };

  const onSkip = () => {
    if (isLastStep(state.step)) {
      void finishHome();
      return;
    }
    move("next");
  };

  const thinking = stepId === "explore" && explore.phase === "thinking";

  // A clock for the "12 s" beside the running step.
  useEffect(() => {
    if (!thinking) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [thinking]);
  const picking = stepId === "explore" && explore.phase === "pick";
  const help = error === null ? null : helpOfSentence(error);

  return (
    <div className="page-form flex flex-col">
      <Card as="section" padding="lg" className="flex flex-col">
        <ProgressDots
          step={shownSteps(skip).indexOf(stepId)}
          total={shownSteps(skip).length}
          label={stepLabel(state.step, skip)}
        />
        {/* Focused by script on each step so the question is read out. It is
            not a control and is never reached by Tab, so it shows no ring. */}
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="font-display mt-6 text-3xl leading-tight tracking-tight focus:outline-none"
        >
          {copy.heading}
        </h1>
        <p className="text-muted-foreground mt-2 text-[15px] leading-relaxed">
          {copy.subtitle}
        </p>

        <div className="mt-6">
          {stepId === "purpose" && (
            <PurposeStep
              answers={state.answers}
              dataModeNote={purposeNote(dataModeSentence(residency.dataMode), {
                demo,
                appMode,
              })}
              demo={demo}
              onToggleRole={(role) => dispatch({ type: "toggle-role", role })}
              onDataChoice={(choice) => dispatch({ type: "set-data-choice", choice })}
            />
          )}
          {stepId === "connect" && <ConnectStep groups={connectGroups} />}
          {stepId === "sources" && (
            <FeaturesStep
              stores={{
                choices: choicesFromStored(state.answers.featureChoices),
                disabledSources: state.answers.disabledSources,
                liveSources: residency.localOnly ? [] : state.answers.liveSources,
                twinNotesOff: state.answers.twinNotesOff,
              }}
              facts={{
                limits: { localOnly: residency.localOnly, appMode },
                signedIn: true,
                availability: sourceAvailability,
                gbd: residency.gbd,
                setUp,
              }}
              onChange={(features) => dispatch({ type: "set-features", features })}
            />
          )}
          {stepId === "residency" && <ResidencyStep config={residency} />}
          {stepId === "explore" && explore.phase === "ask" && (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={interestId}
                className="text-muted-foreground text-xs font-medium"
              >
                In your own words (optional)
              </label>
              <textarea
                id={interestId}
                rows={3}
                maxLength={MAX_INTEREST_LENGTH}
                value={state.answers.interest}
                onChange={(event) =>
                  dispatch({ type: "set-interest", interest: event.target.value })
                }
                placeholder="e.g. how my sleep and HRV move together after hard training days"
                aria-describedby={interestHintId}
                className="border-input bg-background placeholder:text-muted-foreground w-full resize-none rounded-md border px-3 py-2 text-[15px] leading-relaxed"
              />
              <p
                id={interestHintId}
                className="text-muted-foreground text-xs leading-relaxed"
              >
                {interestHint(residency)}
              </p>
            </div>
          )}
          {explore.phase === "thinking" && thinking && (
            <StarterWaitView
              wait={explore.wait}
              elapsedMs={Math.max(0, now - explore.startedAt)}
              onSkip={skipStarters}
            />
          )}
          {picking && (
            <div className="flex flex-col gap-4">
              {explore.result.timedOut === true && (
                <StarterTimedOut onRetry={() => void askForStarters()} />
              )}
              {explore.result.notice !== undefined && (
                <p role="status" className="text-sm leading-relaxed">
                  {explore.result.notice}
                </p>
              )}
              {explore.result.questions.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {explore.result.questions.map((question) => (
                    <li key={question}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void startThread(question)}
                        className="border-border hover:bg-muted w-full rounded-lg border px-3 py-2.5 text-left text-sm leading-relaxed transition-colors disabled:opacity-60"
                      >
                        {question}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form
                className="flex flex-col gap-1.5"
                onSubmit={(event) => {
                  event.preventDefault();
                  void startThread(ownQuestion);
                }}
              >
                <label
                  htmlFor={ownId}
                  className="text-muted-foreground text-xs font-medium"
                >
                  Write your own
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id={ownId}
                    value={ownQuestion}
                    onChange={(event) => setOwnQuestion(event.target.value)}
                    className="border-input bg-background min-w-0 flex-1 rounded-md border px-3 py-1.5 text-sm"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={busy || ownQuestion.trim().length === 0}
                  >
                    Ask
                  </Button>
                </div>
              </form>
              {busy && (
                <p role="status" className="text-muted-foreground text-sm">
                  Opening a new thread&hellip;
                </p>
              )}
            </div>
          )}
        </div>

        {help !== null ? (
          <div className="border-border mt-4 rounded-md border p-4">
            <HelpBody help={help} />
          </div>
        ) : error ? (
          <p role="alert" className="text-destructive mt-4 text-sm">
            {error}
          </p>
        ) : null}

        <div className="border-border mt-8 flex items-center justify-between gap-2 border-t pt-4">
          <Button
            variant="ghost"
            onClick={onBack}
            disabled={busy || thinking || (state.step === 0 && !picking)}
          >
            Back
          </Button>
          {/* Hidden while the model writes: the wait has its own Skip, and a
              second one here would end Get started instead. */}
          <div className={cn("flex items-center gap-2", thinking && "invisible")}>
            <Button variant="ghost" onClick={onSkip} disabled={busy || thinking}>
              Skip
            </Button>
            {!picking && (
              <Button
                variant="primary"
                onClick={onContinue}
                disabled={busy || thinking || !canContinue(state)}
              >
                Continue
              </Button>
            )}
          </div>
        </div>
      </Card>

      <p className="text-muted-foreground mt-4 text-center text-xs">
        <button
          type="button"
          onClick={() => void skipSetup()}
          disabled={busy}
          className="hover:text-foreground underline underline-offset-2"
        >
          Skip setup
        </button>{" "}
        and go straight to TwinLLM. You can come back from Get started in the sidebar.
      </p>
    </div>
  );
};
