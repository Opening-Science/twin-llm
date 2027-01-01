import {
  changedFeatures,
  type FeatureGroupView,
  featureGroupViews,
  type FeatureViewFacts,
  type SourceAvailability,
} from "@/infrastructure/feature-switch-view";
import { type FeatureStores, NO_CHOICES } from "@/infrastructure/feature-switches";

/**
 * Settings (#507, #1257): every keep or withhold choice on one page. The
 * feature switches come first, in the same groups and words as Get started,
 * from the one list in `infrastructure/feature-switches.ts`. Under them are
 * the choices that have no switch here: what is fixed, what is granted on
 * Privacy, and what whoever runs this server set.
 *
 * Pure, so the server renders the first view and the client recomputes it
 * after a switch. Nothing here stores anything: the values come from the
 * stores the choices already had, and the rules that refuse a looser setting
 * than the data mode allows stay in their gates and are only shown.
 */

export type DataMode = "personal" | "synthetic";

export type { SourceAvailability };

/** The stored choices a person can switch here. */
export type SettingsState = FeatureStores;

/** What this server allows, read once on the server. */
export type SettingsFacts = Readonly<{
  mode: DataMode;
  localOnly: boolean;
  /** The Mac app's server, which leaves the website's own pages out. */
  appMode: boolean;
  signedIn: boolean;
  availability: FeatureViewFacts["availability"];
  /** Where chat would take the disease figures from. */
  gbd: FeatureViewFacts["gbd"];
  /** Whether what voice, statistics and the specialists need is set up here. */
  setUp: FeatureViewFacts["setUp"];
  /** Learning uses consented to now; always 0 in synthetic mode. */
  activeConsents: number;
  dataModeSentence: string;
  howToSwitch: string;
}>;

/**
 * Safe defaults per data mode: what someone who never chose has. They are the
 * same for both modes today: twin notes load (their own permit still filters
 * them per turn), every knowledge source is on except the opt-in ones
 * (`OPT_IN_SOURCES`: genome, VCF, imported data, disease figures), which stay
 * off until the person turns them on, and every live public lookup is off. Kept per mode so a mode can tighten one later.
 */
export const SETTING_DEFAULTS: Readonly<Record<DataMode, SettingsState>> = {
  personal: NO_CHOICES,
  synthetic: NO_CHOICES,
};

export type SettingControl =
  | Readonly<{ kind: "fixed"; value: string }>
  | Readonly<{ kind: "link"; value: string; href: string; label: string }>;

export type SettingRow = Readonly<{
  key: string;
  title: string;
  /** What the choice does, in one plain sentence. */
  does: string;
  /** The safe default, in words. */
  safeDefault: string;
  isDefault: boolean;
  control: SettingControl;
}>;

export type SettingsSection = Readonly<{
  id: string;
  title: string;
  intro: string;
  rows: readonly SettingRow[];
}>;

const onOff = (on: boolean): string => (on ? "On" : "Off");

export const featureFacts = (facts: SettingsFacts): FeatureViewFacts => ({
  limits: { localOnly: facts.localOnly, appMode: facts.appMode },
  signedIn: facts.signedIn,
  availability: facts.availability,
  gbd: facts.gbd,
  setUp: facts.setUp,
});

/** The feature switches as Settings draws them. */
export const settingsFeatureGroups = (
  facts: SettingsFacts,
  state: SettingsState,
): readonly FeatureGroupView[] => featureGroupViews(state, featureFacts(facts));

export const FEATURES_INTRO =
  "A feature that is off is left out of every chat answer and skill run. A skill can only narrow these, never widen them. Your genome, your imported files and everything under \u201cGoes online\u201d stay off until you turn them on, and turning one on asks you to confirm first.";

const fixedRows = (facts: SettingsFacts): readonly SettingRow[] => [
  {
    key: "skill-wearables",
    title: "Your own skills on a hosted model",
    does: "A skill you write may run on a hosted model, and your wearable data is withheld from it unless the skill reads wearables and lists only models allowed personal data.",
    safeDefault: "Wearables withheld",
    isDefault: true,
    control: { kind: "fixed", value: "Wearables withheld" },
  },
  {
    key: "imports-genome",
    title: "Imported data and your genome",
    does: "Imported records, wearable exports, VCF variants and genome reports are read only by a model on this machine, never sent to a hosted one.",
    safeDefault: "This machine only",
    isDefault: true,
    control: {
      kind: "fixed",
      value: facts.mode === "personal" ? "This machine only" : "Off in synthetic mode",
    },
  },
  {
    key: "ledger",
    title: "Record of what left this computer",
    does: "Each request to an outside model, wearable sync, thread export and online lookup is written to this record before it's sent. If it can't be written, it isn't sent.",
    safeDefault: "Always on",
    isDefault: true,
    control: {
      kind: "link",
      value: "Always on",
      href: "/customize/privacy",
      label: "See the record",
    },
  },
];

const consentRow = (facts: SettingsFacts): SettingRow => ({
  key: "learning-consent",
  title: "Learning from your data",
  does: "Lets TwinLLM use your own data to train models, build answer keys or test how well models answer. You choose the kinds of data for each use, and can withdraw at any time.",
  safeDefault: "Off",
  isDefault: facts.activeConsents === 0,
  control: {
    kind: "link",
    value:
      facts.mode === "synthetic"
        ? "Not needed: synthetic data only"
        : facts.activeConsents === 0
          ? "Off"
          : `On for ${String(facts.activeConsents)} ${facts.activeConsents === 1 ? "use" : "uses"}`,
    href: "/customize/privacy",
    label: "Change on Customize · Privacy",
  },
});

const serverRows = (facts: SettingsFacts): readonly SettingRow[] => [
  {
    key: "data-mode",
    title: "Data mode",
    does: `${facts.dataModeSentence} ${facts.howToSwitch}`,
    safeDefault: "Set by whoever runs TwinLLM",
    isDefault: true,
    control: {
      kind: "fixed",
      value: facts.mode === "personal" ? "Personal" : "Synthetic",
    },
  },
  {
    key: "local-only",
    title: "Local-only mode",
    does: "Keeps every model on this machine and sends nothing to public databases or analytics.",
    safeDefault: "Set by whoever runs TwinLLM",
    isDefault: true,
    control: { kind: "fixed", value: onOff(facts.localOnly) },
  },
];

/** The choices that have no switch on this page, under the feature switches. */
export const settingsSections = (facts: SettingsFacts): readonly SettingsSection[] => [
  {
    id: "leaves",
    title: "What may leave this machine",
    intro: "Withheld or kept here unless you choose otherwise.",
    rows: fixedRows(facts),
  },
  {
    id: "learning",
    title: "Learning from your data",
    intro: "Every use is off until you grant it, with the exact wording, on Privacy.",
    rows: [consentRow(facts)],
  },
  {
    id: "server",
    title: "Set for this server",
    intro: "These cap everything above. They cannot be switched from the browser.",
    rows: serverRows(facts),
  },
];

/**
 * How many choices differ from their safe default, counting only the ones
 * this server can use: an unavailable switch is neither at nor away from it.
 */
export const changedFromDefault = (
  groups: readonly FeatureGroupView[],
  sections: readonly SettingsSection[],
): number =>
  changedFeatures(groups) +
  sections.flatMap((section) => section.rows).filter((row) => !row.isDefault).length;
