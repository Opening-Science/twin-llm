import { normaliseFeatureChoices } from "@/infrastructure/feature-switches";
import { normaliseDisabledSources } from "@/infrastructure/knowledge-sources";
import { normaliseLiveSources } from "@/infrastructure/live-sources";
import {
  changedLists,
  saveAuditedSettings,
  type SettingChange,
  type SettingSave,
} from "@/infrastructure/setting-save";
import type { AppendInput } from "@/packages/audit/append";

import { normaliseAnswers, type OnboardingAnswers } from "./onboarding-steps";

/**
 * How the first-run flow saves its answers. The switches it shows can also be
 * changed on Settings, and a tab can stay open for days, so a save carries
 * what the page last knew (`loaded`) next to what it shows now. Only what
 * changed on this page is written; everything else keeps its stored value.
 */

export type SwitchChoices = Pick<
  OnboardingAnswers,
  "disabledSources" | "liveSources" | "twinNotesOff" | "featureChoices"
>;

export const switchChoices = (answers: SwitchChoices): SwitchChoices => ({
  disabledSources: answers.disabledSources,
  liveSources: answers.liveSources,
  twinNotesOff: answers.twinNotesOff,
  featureChoices: answers.featureChoices,
});

/** The stored list with only this page's additions and removals applied. */
const mergeList = (
  stored: readonly string[],
  loaded: readonly string[],
  sent: readonly string[],
): readonly string[] => [
  ...stored.filter((id) => sent.includes(id) || !loaded.includes(id)),
  ...sent.filter((id) => !loaded.includes(id) && !stored.includes(id)),
];

export const mergeSwitches = (
  choices: Readonly<{
    stored: SwitchChoices;
    loaded: SwitchChoices;
    sent: SwitchChoices;
  }>,
): SwitchChoices => {
  const { stored, loaded, sent } = choices;
  return {
    disabledSources: normaliseDisabledSources(
      mergeList(stored.disabledSources, loaded.disabledSources, sent.disabledSources),
    ),
    liveSources: normaliseLiveSources(
      mergeList(stored.liveSources, loaded.liveSources, sent.liveSources),
    ),
    twinNotesOff:
      sent.twinNotesOff === loaded.twinNotesOff ? stored.twinNotesOff : sent.twinNotesOff,
    // A switch changed here is added after its stored entry, and the last entry wins.
    featureChoices: normaliseFeatureChoices(
      mergeList(stored.featureChoices, loaded.featureChoices, sent.featureChoices),
    ),
  };
};

/**
 * The page's side of a save. Saves run one after the other, and each takes
 * what is known when it starts, not when it was asked for: on then off, faster
 * than the server answers, must end as off. A failed save leaves it as it was.
 */
export const createFlowSaver = (initial: SwitchChoices) => {
  let known = switchChoices(initial);
  let last: Promise<unknown> = Promise.resolve();
  return <R extends Readonly<{ ok: boolean }>>(
    answers: SwitchChoices,
    send: (loaded: SwitchChoices) => Promise<R>,
  ): Promise<R> => {
    const run = last.then(async () => {
      const result = await send(known);
      if (result.ok) known = switchChoices(answers);
      return result;
    });
    last = run.catch(() => undefined);
    return run;
  };
};

/** The answers as the page sent them, before they are cleaned. */
export type SentAnswers = Readonly<{
  roles: readonly string[];
  dataChoice: string | null;
  interest: string;
  disabledSources: readonly string[];
  liveSources: readonly string[];
  /** Left out by a page loaded before this switch existed. */
  twinNotesOff?: boolean;
  /** Left out by a page loaded before these switches were shown. */
  featureChoices?: readonly string[];
}>;

export type SentSwitches = Readonly<{
  disabledSources: readonly string[];
  liveSources: readonly string[];
  twinNotesOff: boolean;
  featureChoices?: readonly string[];
}>;

export type OnboardingSavePorts = Readonly<{
  /** What is stored now for the switches the flow shows. */
  loadSwitches: () => Promise<SwitchChoices>;
  audit: (event: AppendInput) => Promise<unknown>;
  store: (answers: OnboardingAnswers) => Promise<void>;
  logError: (message: string, errorName: string) => void;
}>;

export const saveFlowAnswers = async (
  ports: OnboardingSavePorts,
  input: Readonly<{
    actor: string;
    answers: SentAnswers;
    /** Left out by a page loaded before saves carried it: its switches are taken as sent. */
    loaded?: SentSwitches;
    localOnly: boolean;
  }>,
): Promise<SettingSave> => {
  const stored = await ports.loadSwitches();
  const cleaned = normaliseAnswers({
    ...input.answers,
    twinNotesOff: input.answers.twinNotesOff ?? stored.twinNotesOff,
    featureChoices: input.answers.featureChoices ?? stored.featureChoices,
  });
  const merged: OnboardingAnswers =
    input.loaded === undefined
      ? cleaned
      : {
          ...cleaned,
          ...mergeSwitches({
            stored,
            loaded: switchChoices(normaliseAnswers(input.loaded)),
            sent: switchChoices(cleaned),
          }),
        };
  // Local-only mode sends nothing to public databases (#6): no live source is kept on.
  const answers = input.localOnly ? { ...merged, liveSources: [] } : merged;
  // Audited under the same name and value as the switch on Settings.
  const notesChange: readonly SettingChange[] =
    answers.twinNotesOff === stored.twinNotesOff
      ? []
      : [{ setting: "twin-notes-loading", value: !answers.twinNotesOff }];
  // Sources, live lookups and twin notes are audited first, as on Settings (#507).
  return saveAuditedSettings(
    {
      audit: ports.audit,
      store: () => ports.store(answers),
      logError: ports.logError,
    },
    {
      actor: input.actor,
      changes: [
        ...changedLists([
          {
            setting: "knowledge-sources",
            before: stored.disabledSources,
            after: answers.disabledSources,
          },
          {
            setting: "live-sources",
            before: stored.liveSources,
            after: answers.liveSources,
          },
          {
            setting: "feature-switches",
            before: stored.featureChoices,
            after: answers.featureChoices,
          },
        ]),
        ...notesChange,
      ],
    },
  );
};
