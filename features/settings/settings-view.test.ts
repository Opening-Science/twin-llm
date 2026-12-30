import { describe, expect, test } from "bun:test";

import { withFeature } from "@/infrastructure/feature-switch-view";
import { NO_CHOICES } from "@/infrastructure/feature-switches";
import {
  type KnowledgeSourceId,
  OPT_IN_SOURCES,
  SWITCHED_SOURCE_IDS,
} from "@/infrastructure/knowledge-sources";

import {
  changedFromDefault,
  featureFacts,
  SETTING_DEFAULTS,
  type SettingRow,
  type SettingsFacts,
  settingsFeatureGroups,
  settingsSections,
  type SettingsState,
} from "./settings-view";

const allAvailable = Object.fromEntries(
  SWITCHED_SOURCE_IDS.map((id) => [id, { available: true, note: null }]),
) as Record<KnowledgeSourceId, { available: boolean; note: string | null }>;

const facts = (overrides: Partial<SettingsFacts> = {}): SettingsFacts => ({
  mode: "personal",
  localOnly: false,
  appMode: false,
  signedIn: true,
  availability: allAvailable,
  gbd: "imported",
  setUp: { voice: true, statistics: true, specialists: true },
  activeConsents: 0,
  dataModeSentence: "This server runs on personal data.",
  howToSwitch: "Whoever runs TwinLLM here sets this.",
  ...overrides,
});

const rows = (f: SettingsFacts): readonly SettingRow[] =>
  settingsSections(f).flatMap((section) => section.rows);

const row = (f: SettingsFacts, key: string): SettingRow => {
  const found = rows(f).find((item) => item.key === key);
  if (found === undefined) throw new Error(`no row ${key}`);
  return found;
};

const switches = (f: SettingsFacts, state: SettingsState) =>
  settingsFeatureGroups(f, state).flatMap((group) => group.rows);

const changed = (f: SettingsFacts, state: SettingsState): number =>
  changedFromDefault(settingsFeatureGroups(f, state), settingsSections(f));

describe("safe defaults", () => {
  test("are the same, and the safe ones, in both data modes", () => {
    expect(SETTING_DEFAULTS.personal).toEqual(SETTING_DEFAULTS.synthetic);
    expect(SETTING_DEFAULTS.personal.twinNotesOff).toBe(false);
    expect([...SETTING_DEFAULTS.personal.disabledSources].sort()).toEqual(
      [...OPT_IN_SOURCES].sort(),
    );
    expect(SETTING_DEFAULTS.personal.liveSources).toEqual([]);
  });

  test("someone who never chose sees every choice at its default", () => {
    for (const mode of ["personal", "synthetic"] as const) {
      expect(changed(facts({ mode }), SETTING_DEFAULTS[mode])).toBe(0);
    }
  });

  test("each row says what it does and its safe default", () => {
    expect(
      rows(facts()).filter((item) => item.does === "" || item.safeDefault === ""),
    ).toEqual([]);
    expect(row(facts(), "skill-wearables").control).toEqual({
      kind: "fixed",
      value: "Wearables withheld",
    });
  });

  test("lists every inventoried choice once: the switches, then what has none", () => {
    expect(switches(facts(), NO_CHOICES).map((item) => item.id)).toEqual([
      "ct-scans",
      "imported-files",
      "genome",
      "wearable-readings",
      "twin-notes",
      "guidelines",
      "research-notes",
      "disease-figures",
      "synthetic-cohort",
      "specialists",
      "skills",
      "suggested-questions",
      "voice",
      "pubmed",
      "ensembl",
      "usage-statistics",
    ]);
    expect(rows(facts()).map((item) => item.key)).toEqual([
      "skill-wearables",
      "imports-genome",
      "ledger",
      "learning-consent",
      "data-mode",
      "local-only",
    ]);
  });
});

describe("the feature switches on Settings", () => {
  test("come in the list's groups, with how many are on", () => {
    expect(
      settingsFeatureGroups(facts(), NO_CHOICES).map((group) => [
        group.label,
        group.on,
        group.total,
      ]),
    ).toEqual([
      ["Your health data", 1, 3],
      ["What chat may use", 9, 10],
      ["Goes online", 0, 3],
    ]);
  });

  test("a switch away from its default is counted in the summary", () => {
    const f = facts();
    const state = withFeature(NO_CHOICES, "pubmed", true, featureFacts(f));
    expect(changed(f, state)).toBe(1);
    expect(changed(f, withFeature(state, "twin-notes", false, featureFacts(f)))).toBe(2);
  });

  test("local-only mode shows lookups unavailable and leaves them out of the summary", () => {
    const f = facts({ localOnly: true });
    const state = withFeature(NO_CHOICES, "pubmed", true, featureFacts(facts()));
    const pubmed = switches(f, state).find((item) => item.id === "pubmed");
    expect(pubmed).toMatchObject({ on: false });
    expect(pubmed?.unavailable).toContain("local-only");
    expect(changed(f, state)).toBe(0);
  });

  test("signed out, every switch is locked", () => {
    expect(
      switches(facts({ signedIn: false }), NO_CHOICES).filter(
        (item) => item.locked === null,
      ),
    ).toEqual([]);
  });
});

describe("choices without a switch here", () => {
  test("imports and genome stay on this machine, or are off in synthetic mode", () => {
    expect(row(facts(), "imports-genome").control).toEqual({
      kind: "fixed",
      value: "This machine only",
    });
    expect(row(facts({ mode: "synthetic" }), "imports-genome").control).toEqual({
      kind: "fixed",
      value: "Off in synthetic mode",
    });
  });

  test("synthetic mode needs no learning consent", () => {
    expect(row(facts({ mode: "synthetic" }), "learning-consent").control).toEqual({
      kind: "link",
      value: "Not needed: synthetic data only",
      href: "/customize/privacy",
      label: "Change on Customize · Privacy",
    });
  });

  test("a granted learning use reads as changed and is counted", () => {
    const f = facts({ activeConsents: 2 });
    expect(row(f, "learning-consent")).toMatchObject({ isDefault: false });
    expect(row(f, "learning-consent").control.value).toBe("On for 2 uses");
    expect(changed(f, NO_CHOICES)).toBe(1);
  });

  test("the server's own settings are shown and cannot be switched", () => {
    expect(row(facts({ localOnly: true }), "local-only").control).toEqual({
      kind: "fixed",
      value: "On",
    });
    expect(row(facts(), "data-mode").control).toEqual({
      kind: "fixed",
      value: "Personal",
    });
  });
});
