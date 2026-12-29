import {
  type FeatureStores,
  normaliseFeatureChoices,
  storedFromChoices,
} from "@/infrastructure/feature-switches";
import {
  type KnowledgeSourceId,
  normaliseDisabledSources,
  OPT_IN_SOURCES,
} from "@/infrastructure/knowledge-sources";
import { type LiveSourceId, normaliseLiveSources } from "@/infrastructure/live-sources";

/**
 * The first-run flow as data: its steps, its answers, and every way a click
 * moves between them. Pure, so the order and the rules are tested without a
 * browser, and the client component only renders what this says.
 *
 * Answers are saved as the person goes, so a trip to a vendor's sign-in page
 * from the "Connect your data" step comes back to the same step.
 */

export const ONBOARDING_STEPS = [
  "purpose",
  "connect",
  "sources",
  "residency",
  "explore",
] as const;

export type OnboardingStepId = (typeof ONBOARDING_STEPS)[number];

export const ROLES = [
  { id: "researcher", label: "Researcher", hint: "Questions over cohorts and methods" },
  {
    id: "clinician-researcher",
    label: "Clinician-researcher",
    hint: "Guideline context beside the numbers",
  },
  { id: "self-tracker", label: "Self-tracker", hint: "My own wearables" },
  { id: "student", label: "Student or learning", hint: "What metrics mean and how" },
] as const;

export type RoleId = (typeof ROLES)[number]["id"];

export const DATA_CHOICES = [
  {
    id: "demo",
    label: "Explore the synthetic demo cohort",
    hint: "Synthea records that describe no real person",
  },
  {
    id: "own",
    label: "Use my own data",
    hint: "Wearables and body scans you link",
  },
] as const;

export type DataChoiceId = (typeof DATA_CHOICES)[number]["id"];

/**
 * The demo cohort is offered only when synthetic people are loaded; a count
 * that is personal mode or could not be read leaves it out (#477). A choice
 * that cannot be picked is not shown (plans/ecosystem.md, "Hide what isn't
 * here").
 */
export const demoAvailable = (people: number | "personal" | "unread"): boolean =>
  typeof people === "number" && people > 0;

/**
 * The data-mode sentence under the purpose step. In the Mac app with no demo
 * people, "This server runs on synthetic data" next to "Use my own data"
 * alone reads as a contradiction, so it is left out there.
 */
export const purposeNote = (
  dataModeNote: string,
  { demo, appMode }: Readonly<{ demo: boolean; appMode: boolean }>,
): string => (appMode && !demo ? "" : dataModeNote);

/**
 * Without the demo, "Use my own data" is the only choice, so it is picked:
 * a saved "demo" answer or no answer becomes "own", and Continue works at once.
 */
export const withAvailableChoice = (
  answers: OnboardingAnswers,
  demo: boolean,
): OnboardingAnswers =>
  !demo && answers.dataChoice !== "own" ? { ...answers, dataChoice: "own" } : answers;

export type OnboardingAnswers = Readonly<{
  roles: readonly RoleId[];
  dataChoice: DataChoiceId | null;
  interest: string;
  disabledSources: readonly KnowledgeSourceId[];
  /** Live public lookups switched on (#6); none by default. */
  liveSources: readonly LiveSourceId[];
  /** Twin notes are held back from chat; they load by default. */
  twinNotesOff: boolean;
  /** The other feature switches a person changed, as stored: `<id>:on` or `<id>:off`. */
  featureChoices: readonly string[];
}>;

export type OnboardingState = Readonly<{
  step: number;
  answers: OnboardingAnswers;
}>;

export const MAX_INTEREST_LENGTH = 500;

export const EMPTY_ANSWERS: OnboardingAnswers = {
  roles: [],
  dataChoice: null,
  interest: "",
  // The personal-data sources start off until the person turns them on (#507).
  disabledSources: OPT_IN_SOURCES,
  liveSources: [],
  twinNotesOff: false,
  featureChoices: [],
};

export const isRoleId = (value: unknown): value is RoleId =>
  ROLES.some((role) => role.id === value);

export const isDataChoiceId = (value: unknown): value is DataChoiceId =>
  DATA_CHOICES.some((choice) => choice.id === value);

const LAST_STEP = ONBOARDING_STEPS.length - 1;

export const clampStep = (step: number): number =>
  Number.isInteger(step) ? Math.min(Math.max(step, 0), LAST_STEP) : 0;

/** Stored values, cleaned: unknown roles go, order follows `ROLES`. */
export const normaliseAnswers = (raw: {
  readonly roles?: unknown;
  readonly dataChoice?: unknown;
  readonly interest?: unknown;
  readonly disabledSources?: unknown;
  readonly liveSources?: unknown;
  readonly twinNotesOff?: unknown;
  readonly featureChoices?: unknown;
}): OnboardingAnswers => {
  const roles = Array.isArray(raw.roles) ? raw.roles : [];
  return {
    roles: ROLES.map((role) => role.id).filter((id) => roles.includes(id)),
    dataChoice: isDataChoiceId(raw.dataChoice) ? raw.dataChoice : null,
    interest:
      typeof raw.interest === "string" ? raw.interest.slice(0, MAX_INTEREST_LENGTH) : "",
    disabledSources: normaliseDisabledSources(raw.disabledSources),
    liveSources: normaliseLiveSources(raw.liveSources),
    twinNotesOff: raw.twinNotesOff === true,
    featureChoices: normaliseFeatureChoices(raw.featureChoices),
  };
};

export type OnboardingAction =
  | Readonly<{ type: "toggle-role"; role: RoleId }>
  | Readonly<{ type: "set-data-choice"; choice: DataChoiceId }>
  | Readonly<{ type: "set-interest"; interest: string }>
  | Readonly<{ type: "set-features"; features: FeatureStores }>
  | Readonly<{ type: "next"; skip?: readonly OnboardingStepId[] }>
  | Readonly<{ type: "back"; skip?: readonly OnboardingStepId[] }>;

/**
 * The step one move forward or back, passing over skipped steps (a step with
 * nothing left to do). The first and last steps are never skipped.
 */
export const moveStep = (
  step: number,
  direction: 1 | -1,
  skip: readonly OnboardingStepId[] = [],
): number => {
  let next = clampStep(step + direction);
  while (next > 0 && next < LAST_STEP && skip.includes(ONBOARDING_STEPS[next]!)) {
    next = clampStep(next + direction);
  }
  return next;
};

/** The step to open at: a skipped one opens at the step after it. */
export const openingStep = (
  step: number,
  skip: readonly OnboardingStepId[] = [],
): number => {
  const at = clampStep(step);
  return skip.includes(ONBOARDING_STEPS[at]!) ? moveStep(at, 1, skip) : at;
};

/** The steps shown, for the progress dots: the skipped ones are not counted. */
export const shownSteps = (
  skip: readonly OnboardingStepId[] = [],
): readonly OnboardingStepId[] => ONBOARDING_STEPS.filter((id) => !skip.includes(id));

export const onboardingReducer = (
  state: OnboardingState,
  action: OnboardingAction,
): OnboardingState => {
  const { answers } = state;
  switch (action.type) {
    case "toggle-role":
      return {
        ...state,
        answers: normaliseAnswers({
          ...answers,
          roles: answers.roles.includes(action.role)
            ? answers.roles.filter((role) => role !== action.role)
            : [...answers.roles, action.role],
        }),
      };
    case "set-data-choice":
      return { ...state, answers: { ...answers, dataChoice: action.choice } };
    case "set-interest":
      return {
        ...state,
        answers: { ...answers, interest: action.interest.slice(0, MAX_INTEREST_LENGTH) },
      };
    case "set-features":
      return {
        ...state,
        answers: {
          ...answers,
          disabledSources: normaliseDisabledSources(action.features.disabledSources),
          liveSources: normaliseLiveSources(action.features.liveSources),
          twinNotesOff: action.features.twinNotesOff,
          featureChoices: storedFromChoices(action.features.choices),
        },
      };
    case "next":
      return { ...state, step: moveStep(state.step, 1, action.skip) };
    case "back":
      return { ...state, step: moveStep(state.step, -1, action.skip) };
  }
};

/**
 * Whether Continue is enabled. Only the first step asks for an answer: one
 * role and one data choice. Every step can still be skipped.
 */
export const canContinue = (state: OnboardingState): boolean =>
  ONBOARDING_STEPS[clampStep(state.step)] === "purpose"
    ? state.answers.roles.length > 0 && state.answers.dataChoice !== null
    : true;

export const isLastStep = (step: number): boolean => clampStep(step) === LAST_STEP;

/** "Step 2 of 5", for the progress dots' label, counting only the steps shown. */
export const stepLabel = (
  step: number,
  skip: readonly OnboardingStepId[] = [],
): string => {
  const shown = shownSteps(skip);
  const at = Math.max(0, shown.indexOf(ONBOARDING_STEPS[clampStep(step)]!));
  return `Step ${String(at + 1)} of ${String(shown.length)}`;
};
