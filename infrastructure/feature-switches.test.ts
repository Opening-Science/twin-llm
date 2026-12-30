import { describe, expect, test } from "bun:test";

import {
  choicesFromStored,
  FEATURE_GROUPS,
  FEATURE_IDS,
  FEATURE_SWITCHES,
  featureChosen,
  featureOn,
  featureShown,
  featuresOff,
  featuresOfGroup,
  featureSwitch,
  groupOnCount,
  isFeatureId,
  NO_CHOICES,
  normaliseFeatureChoices,
  serverAllows,
  setFeature,
  storedFromChoices,
  storesFromRow,
} from "./feature-switches";
import { KNOWLEDGE_SOURCE_IDS } from "./knowledge-sources";
import { LIVE_SOURCE_IDS } from "./live-sources";

const OPEN = { localOnly: false, appMode: false } as const;
const LOCAL = { localOnly: true, appMode: false } as const;
const MAC_APP = { localOnly: true, appMode: true } as const;

describe("the list of feature switches", () => {
  test("33 switches in six groups, each id once and in the list's order", () => {
    expect(FEATURE_SWITCHES).toHaveLength(33);
    expect(FEATURE_SWITCHES.map((feature) => feature.id)).toEqual([...FEATURE_IDS]);
    expect(new Set(FEATURE_IDS).size).toBe(FEATURE_IDS.length);
    expect(FEATURE_GROUPS.map((group) => featuresOfGroup(group.id).length)).toEqual([
      8, 10, 3, 7, 2, 3,
    ]);
  });

  test("23 switches are kept in the new list, 10 in the stores that already existed", () => {
    const kept = FEATURE_SWITCHES.filter((feature) => feature.holder.by === "choices");
    expect(kept).toHaveLength(23);
    // Only usage statistics sends data out by itself, so only it waits for a yes.
    expect(
      kept.filter((feature) => !feature.initial).map((feature) => feature.id),
    ).toEqual(["usage-statistics"]);
  });

  test("a switch of the new list shows only once its feature asks the check", () => {
    const shown = FEATURE_SWITCHES.filter(featureShown);
    expect(shown).toHaveLength(16);
    expect(
      shown
        .filter((feature) => feature.holder.by === "choices")
        .map((feature) => feature.id),
    ).toEqual([
      "ct-scans",
      "specialists",
      "skills",
      "suggested-questions",
      "voice",
      "usage-statistics",
    ]);
  });

  test("stored entries are cleaned: one per switch, the last wins, unknown ones go", () => {
    expect(
      normaliseFeatureChoices([
        "lab:off",
        "kiosk:off",
        "kiosk:on",
        "guidelines:off",
        "gone:on",
        7,
      ]),
    ).toEqual(["kiosk:on", "lab:off"]);
    expect(normaliseFeatureChoices(null)).toEqual([]);
  });

  test("every switch has a name and one plain line that ends as a sentence", () => {
    for (const feature of FEATURE_SWITCHES) {
      expect(feature.label.trim()).not.toBe("");
      expect(feature.line.endsWith(".")).toBe(true);
      expect(feature.line).not.toMatch(/made[- ]up/i);
    }
  });

  test("every knowledge source and live lookup is held by exactly one switch", () => {
    const held = FEATURE_SWITCHES.flatMap((feature) =>
      feature.holder.by === "knowledge-sources" ? feature.holder.ids : [],
    );
    expect([...held].sort()).toEqual([...KNOWLEDGE_SOURCE_IDS].sort());
    const live = FEATURE_SWITCHES.flatMap((feature) =>
      feature.holder.by === "live-source" ? [feature.holder.id] : [],
    );
    expect([...live].sort()).toEqual([...LIVE_SOURCE_IDS].sort());
  });

  test("health data, wearable readings, twin notes, disease figures, everything online and the street map are guarded", () => {
    const guarded = FEATURE_SWITCHES.filter((feature) => feature.guarded).map(
      (feature) => feature.id,
    );
    expect(guarded).toEqual([
      ...featuresOfGroup("health-data").map((feature) => feature.id),
      "wearable-readings",
      "twin-notes",
      "disease-figures",
      ...featuresOfGroup("online").map((feature) => feature.id),
      "street-map",
    ]);
  });

  test("isFeatureId knows the list and nothing else", () => {
    expect(isFeatureId("kiosk")).toBe(true);
    expect(isFeatureId("kiosks")).toBe(false);
    expect(isFeatureId(7)).toBe(false);
    expect(featureSwitch("kiosk").label).toBe("Kiosk");
  });
});

describe("the stored list of choices", () => {
  test("reads on and off, and drops what it does not know", () => {
    expect(
      choicesFromStored([
        "kiosk:off",
        "dashboard:on",
        "kiosk",
        "kiosk:maybe",
        "nothing:off",
        ":off",
        42,
        // Held by the knowledge sources, so never by this list.
        "guidelines:off",
      ]),
    ).toEqual({ kiosk: false, dashboard: true });
    expect(choicesFromStored(null)).toEqual({});
    expect(choicesFromStored("kiosk:off")).toEqual({});
  });

  test("the last entry for a switch wins", () => {
    expect(choicesFromStored(["kiosk:off", "kiosk:on"])).toEqual({ kiosk: true });
  });

  test("writes the list's order, keeps a choice equal to the default, and round-trips", () => {
    const stored = storedFromChoices({ lab: false, kiosk: true, oura: false });
    expect(stored).toEqual(["oura:off", "kiosk:on", "lab:off"]);
    expect(choicesFromStored(stored)).toEqual({ oura: false, kiosk: true, lab: false });
    // A switch another store holds is never written here.
    expect(storedFromChoices({ guidelines: false, pubmed: true })).toEqual([]);
  });
});

describe("what is on for a person", () => {
  test("someone who never chose has the switches' starting values", () => {
    const off = FEATURE_IDS.filter((id) => !featureChosen(id, NO_CHOICES));
    // The opt-in sources and everything online start off; all else is on.
    expect(off).toEqual([
      "imported-files",
      "genome",
      "disease-figures",
      "pubmed",
      "ensembl",
      "usage-statistics",
    ]);
  });

  test("a choice in the list overrides the default, either way", () => {
    const stores = storesFromRow({ featureChoices: ["kiosk:off", "dashboard:on"] });
    expect(featureOn("kiosk", stores, OPEN)).toBe(false);
    expect(featureOn("dashboard", stores, OPEN)).toBe(true);
    expect(featureOn("twin-recap", stores, OPEN)).toBe(true);
  });

  test("the existing stores decide their own switches", () => {
    const stores = storesFromRow({
      disabledSources: ["wearable-analytics", "cohort-records"],
      optedInSources: ["imported-data", "ark-genome"],
      liveSources: ["pubmed"],
      twinNotesOff: true,
    });
    expect(featureOn("wearable-readings", stores, OPEN)).toBe(false);
    // Records off takes the analysis that needs them with it.
    expect(featureOn("synthetic-cohort", stores, OPEN)).toBe(false);
    expect(featureOn("imported-files", stores, OPEN)).toBe(true);
    // One of the genome's two sources is still off.
    expect(featureOn("genome", stores, OPEN)).toBe(false);
    expect(featureOn("pubmed", stores, OPEN)).toBe(true);
    expect(featureOn("ensembl", stores, OPEN)).toBe(false);
    expect(featureOn("twin-notes", stores, OPEN)).toBe(false);
    expect(featureOn("guidelines", stores, OPEN)).toBe(true);
  });

  test("the server's limits win over a choice", () => {
    const stores = storesFromRow({ liveSources: ["pubmed", "ensembl"] });
    expect(featureOn("pubmed", stores, OPEN)).toBe(true);
    expect(featureOn("pubmed", stores, LOCAL)).toBe(false);
    expect(featureOn("usage-statistics", stores, LOCAL)).toBe(false);
    expect(featureOn("lab", stores, LOCAL)).toBe(true);
    expect(featureOn("lab", stores, MAC_APP)).toBe(false);
    expect(serverAllows("street-map", LOCAL)).toBe(true);
    expect(serverAllows("kiosk", MAC_APP)).toBe(true);
  });

  test("choices that cannot be read: guarded switches off, the rest at their default", () => {
    const off = featuresOff(null, OPEN);
    expect(off).toEqual(
      FEATURE_SWITCHES.filter((feature) => feature.guarded).map((feature) => feature.id),
    );
    expect(featureOn("guidelines", null, OPEN)).toBe(true);
    expect(featureOn("oura", null, OPEN)).toBe(false);
    expect(featureOn("twin-notes", null, OPEN)).toBe(false);
  });

  test("a group counts what is on over what the server allows", () => {
    expect(groupOnCount("health-data", NO_CHOICES, OPEN)).toEqual({ on: 6, total: 8 });
    expect(groupOnCount("online", NO_CHOICES, OPEN)).toEqual({ on: 0, total: 3 });
    expect(groupOnCount("online", NO_CHOICES, LOCAL)).toEqual({ on: 0, total: 0 });
    expect(groupOnCount("twin", NO_CHOICES, LOCAL)).toEqual({ on: 7, total: 7 });
    expect(groupOnCount("pages", NO_CHOICES, MAC_APP)).toEqual({ on: 2, total: 2 });
    expect(groupOnCount("health-data", null, OPEN)).toEqual({ on: 0, total: 8 });
  });
});

describe("turning a switch on or off", () => {
  test("a switch in the list is written to the list only", () => {
    const next = setFeature(NO_CHOICES, "kiosk", false);
    expect(next.choices).toEqual({ kiosk: false });
    expect(next.disabledSources).toEqual(NO_CHOICES.disabledSources);
    expect(featureChosen("kiosk", next)).toBe(false);
    expect(featureChosen("kiosk", setFeature(next, "kiosk", true))).toBe(true);
  });

  test("a switch held by knowledge sources moves each of them", () => {
    const off = setFeature(NO_CHOICES, "synthetic-cohort", false);
    expect(off.disabledSources).toContain("cohort-records");
    expect(off.disabledSources).toContain("cohort-analytics");
    expect(off.choices).toEqual({});
    const on = setFeature(off, "synthetic-cohort", true);
    expect(featureChosen("synthetic-cohort", on)).toBe(true);
    const genome = setFeature(NO_CHOICES, "genome", true);
    expect(genome.disabledSources).not.toContain("ark-genome");
    expect(genome.disabledSources).not.toContain("vcf-variants");
    expect(featureChosen("imported-files", genome)).toBe(false);
  });

  test("a live lookup and twin notes go to their own stores", () => {
    const live = setFeature(NO_CHOICES, "ensembl", true);
    expect(live.liveSources).toEqual(["ensembl"]);
    expect(setFeature(live, "ensembl", false).liveSources).toEqual([]);
    const notes = setFeature(NO_CHOICES, "twin-notes", false);
    expect(notes.twinNotesOff).toBe(true);
    expect(featureChosen("twin-notes", setFeature(notes, "twin-notes", true))).toBe(true);
  });
});
