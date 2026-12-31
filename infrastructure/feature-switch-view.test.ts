import { describe, expect, test } from "bun:test";

import {
  changedFeatures,
  featureGroupViews,
  featureSave,
  type FeatureViewFacts,
  groupCountText,
  offInLocalOnly,
  usableFeatureGroups,
  withFeature,
} from "./feature-switch-view";
import { type FeatureStores, NO_CHOICES, storesFromRow } from "./feature-switches";
import { type KnowledgeSourceId, SWITCHED_SOURCE_IDS } from "./knowledge-sources";

const availability = (
  missing: readonly KnowledgeSourceId[] = [],
): FeatureViewFacts["availability"] =>
  Object.fromEntries(
    SWITCHED_SOURCE_IDS.map((id) => [
      id,
      missing.includes(id)
        ? { available: false, note: "Not set up" }
        : { available: true, note: null },
    ]),
  ) as FeatureViewFacts["availability"];

const FACTS: FeatureViewFacts = {
  limits: { localOnly: false, appMode: false },
  signedIn: true,
  availability: availability(),
  gbd: "imported",
  setUp: { voice: true, statistics: true, specialists: true },
};

const rowOf = (stores: FeatureStores, id: string, facts: FeatureViewFacts = FACTS) => {
  const found = featureGroupViews(stores, facts)
    .flatMap((group) => group.rows)
    .find((row) => row.id === id);
  if (found === undefined) throw new Error(`no row ${id}`);
  return found;
};

describe("the groups Get started and Settings draw", () => {
  test("only groups with a switch that stops work today, in the list's order", () => {
    const groups = featureGroupViews(NO_CHOICES, FACTS);
    expect(groups.map((group) => group.label)).toEqual([
      "Your health data",
      "What chat may use",
      "Goes online",
    ]);
    expect(groups.map((group) => group.rows.map((row) => row.id))).toEqual([
      ["ct-scans", "imported-files", "genome"],
      [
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
      ],
      ["pubmed", "ensembl", "usage-statistics"],
    ]);
  });

  test("someone who never chose: personal files, figures and everything online off, the rest on, all at the default", () => {
    const groups = featureGroupViews(NO_CHOICES, FACTS);
    expect(groups.map((group) => [group.on, group.total])).toEqual([
      [1, 3],
      [9, 10],
      [0, 3],
    ]);
    expect(changedFeatures(groups)).toBe(0);
    for (const row of groups.flatMap((group) => group.rows)) {
      expect(row.isDefault).toBe(true);
      expect(row.locked).toBeNull();
      expect(row.line.length).toBeGreaterThan(20);
    }
  });

  test("turning on personal data or something online asks first; the rest do not", () => {
    const asks = featureGroupViews(NO_CHOICES, FACTS)
      .flatMap((group) => group.rows)
      .filter((row) => row.confirmOn !== null)
      .map((row) => row.id);
    expect(asks).toEqual([
      "imported-files",
      "genome",
      "pubmed",
      "ensembl",
      "usage-statistics",
    ]);
    const statistics = rowOf(NO_CHOICES, "usage-statistics");
    expect(statistics).toMatchObject({ on: false, safeDefault: false, isDefault: true });
    expect(statistics.confirmOn).toContain("sent to PostHog with your account ID");
    expect(statistics.confirmOn).toContain("IP address");
    expect(rowOf(NO_CHOICES, "pubmed").confirmOn).toContain("NCBI");
    expect(rowOf(NO_CHOICES, "genome").confirmOn).toContain("Turn on Genome?");
  });

  test("a lookup says who receives what, and what is never sent", () => {
    const [sent, never] = rowOf(NO_CHOICES, "ensembl").details;
    expect(sent).toStartWith("Sent to Ensembl");
    expect(never).toStartWith("Never sent:");
    expect(rowOf(NO_CHOICES, "guidelines").details).toEqual([]);
  });
});

describe("a switch kept in the list of choices", () => {
  test("turns off and on without a question, and is saved through that list", () => {
    expect(featureSave("suggested-questions")).toBe("choices");
    expect(rowOf(NO_CHOICES, "suggested-questions")).toMatchObject({
      on: true,
      isDefault: true,
      confirmOn: null,
      locked: null,
    });
    const off = withFeature(NO_CHOICES, "suggested-questions", false, FACTS);
    expect(off.choices).toEqual({ "suggested-questions": false });
    expect(rowOf(off, "suggested-questions")).toMatchObject({
      on: false,
      isDefault: false,
    });
    const on = withFeature(off, "suggested-questions", true, FACTS);
    expect(rowOf(on, "suggested-questions")).toMatchObject({ on: true, isDefault: true });
  });

  test("CT scans says whose scans they are, and going off turns nothing else off", () => {
    const row = rowOf(NO_CHOICES, "ct-scans");
    expect(row).toMatchObject({ on: true, unavailable: null, confirmOn: null });
    expect(row.line).toContain("other people's scans, from open data");
    const off = withFeature(NO_CHOICES, "ct-scans", false, FACTS);
    expect(off).toEqual({ ...NO_CHOICES, choices: { "ct-scans": false } });
    expect(rowOf(off, "ct-scans")).toMatchObject({ on: false, isDefault: false });
  });

  test("Specialists needs neither service, asks nothing first and is kept in the list of choices", () => {
    const bare = {
      ...FACTS,
      limits: { localOnly: true, appMode: true },
      setUp: { voice: false, statistics: false, specialists: true },
    };
    expect(rowOf(NO_CHOICES, "specialists", bare)).toMatchObject({
      on: true,
      unavailable: null,
      locked: null,
      confirmOn: null,
    });
    const off = withFeature(NO_CHOICES, "specialists", false, bare);
    expect(off).toEqual({ ...NO_CHOICES, choices: { specialists: false } });
    expect(rowOf(off, "specialists", bare)).toMatchObject({
      on: false,
      isDefault: false,
    });
    expect(rowOf(off, "skills", bare).on).toBe(true);
  });
});

describe("a switch whose service is not set up here", () => {
  const bare = {
    ...FACTS,
    setUp: { voice: false, statistics: false, specialists: false },
  };

  test("is unavailable, says why and is never drawn as on", () => {
    for (const id of ["voice", "usage-statistics"]) {
      const row = rowOf(NO_CHOICES, id, bare);
      expect(row.on).toBe(false);
      expect(row.unavailable).toMatch(/not set up on this server/i);
      expect(row.locked).toBe(row.unavailable);
      expect(rowOf(NO_CHOICES, id)).toMatchObject({ unavailable: null, locked: null });
    }
    const specialists = rowOf(NO_CHOICES, "specialists", bare);
    expect(specialists).toMatchObject({ on: false, isDefault: true });
    expect(specialists.unavailable).toMatch(/only on models from Ollama/);
    expect(rowOf(NO_CHOICES, "skills", bare).unavailable).toBeNull();
    expect(changedFeatures(featureGroupViews(NO_CHOICES, bare))).toBe(0);
  });

  test("local-only mode is named as the reason, in the statistics' own words", () => {
    const local = { ...bare, limits: { localOnly: true, appMode: false } };
    const row = rowOf(NO_CHOICES, "usage-statistics", local);
    expect(row.unavailable).toBe(
      "Off on this server: local-only mode sends no statistics.",
    );
    expect(offInLocalOnly(row)).toBe(true);
    expect(offInLocalOnly(rowOf(NO_CHOICES, "pubmed", local))).toBe(true);
    expect(offInLocalOnly(rowOf(NO_CHOICES, "voice", local))).toBe(false);
  });

  test("usage statistics says what PostHog receives and what it never does", () => {
    const [sent, never] = rowOf(NO_CHOICES, "usage-statistics").details;
    expect(sent).toStartWith("Sent to PostHog:");
    for (const part of [
      "account ID",
      "chat's ID",
      "whether each answer finished",
      "timing and counts",
      "wearable or scan data",
      "IP address",
      "browser and screen",
      "copy a chat's link",
      "addresses of the pages",
      "organ, scan, day, skill or synthetic person",
      "searched for",
    ]) {
      expect(sent).toContain(part);
    }
    expect(never).toStartWith("Never sent: the text of a question or an answer");
  });
});

describe("one switch over several sources", () => {
  test("off turns every part off, on turns every part on", () => {
    const off = withFeature(NO_CHOICES, "synthetic-cohort", false, FACTS);
    expect(off.disabledSources).toContain("cohort-records");
    expect(off.disabledSources).toContain("cohort-analytics");
    expect(rowOf(off, "synthetic-cohort").on).toBe(false);
    const on = withFeature(off, "synthetic-cohort", true, FACTS);
    expect(rowOf(on, "synthetic-cohort")).toMatchObject({ on: true, partly: false });
  });

  test("a part that is still on shows the switch on, as partly, and changed", () => {
    const mixed = storesFromRow({ disabledSources: ["cohort-analytics"] });
    expect(rowOf(mixed, "synthetic-cohort")).toMatchObject({
      on: true,
      partly: true,
      isDefault: false,
    });
    const off = withFeature(mixed, "synthetic-cohort", false, FACTS);
    expect(rowOf(off, "synthetic-cohort")).toMatchObject({ on: false, partly: false });
  });

  test("a part this server cannot use is neither counted nor moved", () => {
    const facts = { ...FACTS, availability: availability(["vcf-variants"]) };
    const on = withFeature(NO_CHOICES, "genome", true, facts);
    expect(on.disabledSources).not.toContain("ark-genome");
    expect(on.disabledSources).toContain("vcf-variants");
    expect(rowOf(on, "genome", facts)).toMatchObject({ on: true, partly: false });
  });
});

describe("what the server allows caps every switch", () => {
  test("local-only mode: lookups are unavailable, whatever is stored", () => {
    const stores = storesFromRow({ liveSources: ["pubmed"] });
    const facts = { ...FACTS, limits: { localOnly: true, appMode: false } };
    const row = rowOf(stores, "pubmed", facts);
    expect(row.on).toBe(false);
    expect(row.unavailable).toContain("local-only");
    expect(row.locked).toBe(row.unavailable);
    const online = featureGroupViews(stores, facts).find(
      (group) => group.id === "online",
    );
    expect([online?.on, online?.total]).toEqual([0, 0]);
    expect(changedFeatures(featureGroupViews(stores, facts))).toBe(0);
  });

  test("a switch whose sources are all missing says why and cannot be changed", () => {
    const facts = { ...FACTS, availability: availability(["gbd"]) };
    const row = rowOf(NO_CHOICES, "disease-figures", facts);
    expect(row).toMatchObject({
      on: false,
      unavailable: "Not set up",
      locked: "Not set up",
    });
    const { groups, hidden } = usableFeatureGroups(featureGroupViews(NO_CHOICES, facts));
    expect(hidden).toBe(1);
    expect(groups.flatMap((group) => group.rows).map((entry) => entry.id)).not.toContain(
      "disease-figures",
    );
  });

  test("a row keeps what each of its sources reads, in the old rows' words", () => {
    const cohort = rowOf(NO_CHOICES, "synthetic-cohort").covers;
    expect(cohort).toHaveLength(2);
    expect(cohort[0]).toStartWith("Subjects and observations: List subjects");
    expect(cohort[1]).toStartWith("Trends and baselines: Trend, baseline deviation");
    expect(cohort[1]).toContain("heart rhythm recordings");
    expect(cohort.join(" ")).not.toContain("Needs Subjects and observations on");
    expect(rowOf(NO_CHOICES, "genome").covers).toHaveLength(2);
    expect(rowOf(NO_CHOICES, "guidelines").covers).toEqual([
      "Published guideline text indexed locally, cited as reference.",
    ]);
    expect(rowOf(NO_CHOICES, "pubmed").covers).toEqual([]);
    expect(rowOf(NO_CHOICES, "twin-notes").covers).toEqual([]);
  });

  test("the disease figures sit where they really run, and start off everywhere", () => {
    const place = (gbd: FeatureViewFacts["gbd"], available = true) => {
      const facts = {
        ...FACTS,
        gbd,
        availability: availability(available ? [] : ["gbd"]),
      };
      const groups = featureGroupViews(NO_CHOICES, facts).filter((group) =>
        group.rows.some((entry) => entry.id === "disease-figures"),
      );
      expect(groups).toHaveLength(1);
      return { group: groups[0]?.id, ...rowOf(NO_CHOICES, "disease-figures", facts) };
    };
    const here = place("imported");
    expect(here).toMatchObject({ group: "chat", on: false, unavailable: null });
    expect(here.line).toContain("read on this machine");
    expect(here.line).not.toContain("IHME GBD server");
    expect(here.confirmOn).toBeNull();
    expect(here.covers).toEqual([]);

    const online = place("remote");
    expect(online).toMatchObject({ group: "online", on: false, unavailable: null });
    expect(online.line).toContain("The IHME GBD server receives the measure, cause");
    expect(online.covers).toEqual([]);
    expect(online.confirmOn).toBe(
      "Turn on World disease figures? Sent to the IHME GBD server: the measure, cause, place, year, age and sex you ask about.",
    );

    expect(place("none", false)).toMatchObject({ group: "chat", on: false });
  });

  test("disease figures turned on where they are imported are off, and ask, online", () => {
    const online: FeatureViewFacts = { ...FACTS, gbd: "remote" };
    const here = withFeature(NO_CHOICES, "disease-figures", true, FACTS);
    expect(rowOf(here, "disease-figures")).toMatchObject({ on: true, isDefault: false });

    // The imported figures are deleted and the server would ask IHME.
    const later = rowOf(here, "disease-figures", online);
    expect(later).toMatchObject({ on: false, partly: false, unavailable: null });
    expect(later.confirmOn).toStartWith(
      "Turn on World disease figures? Sent to the IHME",
    );

    // After that second yes it is on in both places, and off means off in both.
    const asked = withFeature(here, "disease-figures", true, online);
    expect(rowOf(asked, "disease-figures", online)).toMatchObject({
      on: true,
      partly: false,
    });
    expect(rowOf(asked, "disease-figures").on).toBe(true);
    for (const facts of [FACTS, online]) {
      const off = withFeature(asked, "disease-figures", false, facts);
      expect(off.disabledSources).toEqual(NO_CHOICES.disabledSources);
    }
  });

  test("a group's count line adds up with the rows under it", () => {
    const textOf = (facts: FeatureViewFacts) =>
      Object.fromEntries(
        featureGroupViews(NO_CHOICES, facts).map((group) => [
          group.id,
          groupCountText(group),
        ]),
      );
    expect(textOf(FACTS)).toMatchObject({ chat: "9 of 10 on", online: "0 of 3 on" });
    expect(textOf({ ...FACTS, availability: availability(["gbd"]) }).chat).toBe(
      "9 of 10 on, 1 unavailable",
    );
    expect(textOf({ ...FACTS, limits: { localOnly: true, appMode: false } }).online).toBe(
      "None available here",
    );
  });

  test("a group with nothing usable is left out of Get started", () => {
    const facts = { ...FACTS, limits: { localOnly: true, appMode: false } };
    const { groups, hidden } = usableFeatureGroups(featureGroupViews(NO_CHOICES, facts));
    expect(groups.map((group) => group.id)).toEqual(["health-data", "chat"]);
    expect(hidden).toBe(3);
  });

  test("signed out, every switch is locked but not unavailable", () => {
    const rows = featureGroupViews(NO_CHOICES, { ...FACTS, signedIn: false }).flatMap(
      (group) => group.rows,
    );
    expect(rows.every((row) => row.locked === "Sign in to change this.")).toBe(true);
    expect(rows.every((row) => row.unavailable === null)).toBe(true);
  });
});

describe("a change", () => {
  test("is counted against what someone who never chose has", () => {
    const stores = withFeature(
      withFeature(NO_CHOICES, "twin-notes", false, FACTS),
      "pubmed",
      true,
      FACTS,
    );
    const groups = featureGroupViews(stores, FACTS);
    expect(changedFeatures(groups)).toBe(2);
    expect(rowOf(stores, "twin-notes")).toMatchObject({ on: false, safeDefault: true });
    expect(rowOf(stores, "pubmed")).toMatchObject({ on: true, safeDefault: false });
  });

  test("is saved through the store that already held it", () => {
    expect(featureSave("guidelines")).toBe("knowledge-sources");
    expect(featureSave("ensembl")).toBe("live-sources");
    expect(featureSave("twin-notes")).toBe("twin-notes");
    expect(featureSave("kiosk")).toBe("choices");
  });
});
