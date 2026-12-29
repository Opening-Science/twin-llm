import { describe, expect, test } from "bun:test";

import {
  disabledFromStored,
  disabledToolNames,
  groupOnCount,
  KNOWLEDGE_SOURCE_GROUPS,
  normaliseDisabledSources,
  setGroupEnabled,
  setSourceEnabled,
  storedFromDisabled,
  withoutDisabledTools,
} from "./knowledge-sources";

describe("opt-in sources (#507)", () => {
  test("nothing stored keeps the figures, genome, VCF and imported data off and the rest on", () => {
    expect(disabledFromStored({})).toEqual([
      "gbd",
      "ark-genome",
      "vcf-variants",
      "imported-data",
      "gbd-online",
    ]);
    expect(disabledFromStored({ disabledSources: [], optedInSources: [] })).toEqual([
      "gbd",
      "ark-genome",
      "vcf-variants",
      "imported-data",
      "gbd-online",
    ]);
  });

  test("an opt-in source is on only once opted in; an opt-out id for it is ignored", () => {
    expect(
      disabledFromStored({
        disabledSources: ["gbd", "vcf-variants"],
        optedInSources: ["vcf-variants", "imported-data", "nope"],
      }),
    ).toEqual(["gbd", "ark-genome", "gbd-online"]);
  });

  test("an effective list round-trips through the two stored columns", () => {
    const stored = storedFromDisabled(["guidelines", "ark-genome"]);
    expect(stored).toEqual({
      disabledSources: ["guidelines"],
      optedInSources: ["gbd", "vcf-variants", "imported-data", "gbd-online"],
    });
    expect(disabledFromStored(stored)).toEqual(["guidelines", "ark-genome"]);
  });

  test("a source never opted in has its tools dropped from chat", () => {
    const dropped = disabledToolNames(disabledFromStored({}));
    expect(dropped.has("genome_variants")).toBe(true);
    expect(dropped.has("gbd_estimate")).toBe(true);
    expect(dropped.has("gbd_population")).toBe(true);
    expect(dropped.has("list_subjects")).toBe(false);
  });
});

describe("asking the remote server for disease figures", () => {
  test("a yes to the figures read here is no yes to asking online", () => {
    // What someone has stored who turned the switch on with figures imported.
    const off = disabledFromStored({ optedInSources: ["gbd"] });
    expect(off).not.toContain("gbd");
    expect(off).toContain("gbd-online");
    const dropped = disabledToolNames(off);
    expect(dropped.has("gbd_estimate")).toBe(false);
    expect(dropped.has("gbd_population")).toBe(true);
  });

  test("a yes to asking online covers both, and a no takes back both", () => {
    const start = disabledFromStored({});
    const online = setSourceEnabled(start, "gbd-online", true);
    expect(online).toEqual(["ark-genome", "vcf-variants", "imported-data"]);
    expect(disabledFromStored(storedFromDisabled(online))).toEqual(online);
    expect(setSourceEnabled(online, "gbd", false)).toEqual(start);
    // Stored alone, it opens nothing.
    expect(disabledFromStored({ optedInSources: ["gbd-online"] })).toEqual(start);
  });
});

const CHAT_TOOL_NAMES = [
  "list_subjects",
  "subject_window",
  "observations_for_subject",
  "latest_by_loinc",
  "summary_stats",
  "trend",
  "baseline_deviation",
  "coverage",
  "compare_windows",
  "gbd_population",
  "guideline_search",
  "knowledge_search",
] as const;

const tools = Object.fromEntries(CHAT_TOOL_NAMES.map((name) => [name, `tool:${name}`]));
const group = (id: string) => {
  const found = KNOWLEDGE_SOURCE_GROUPS.find((item) => item.id === id);
  if (!found) throw new Error(`no group ${id}`);
  return found;
};

describe("knowledge source preferences", () => {
  test("stored ids are cleaned: unknown and repeated ids go, catalogue order", () => {
    expect(normaliseDisabledSources(["gbd", "pubmed", "guidelines", "gbd", 7])).toEqual([
      "guidelines",
      "gbd",
      "gbd-online",
    ]);
    expect(normaliseDisabledSources(null)).toEqual([]);
    expect(normaliseDisabledSources("gbd")).toEqual([]);
  });

  test("disabled sources map to their tool names", () => {
    expect([...disabledToolNames(["cohort-analytics", "gbd"])].sort()).toEqual([
      "baseline_deviation",
      "cohort_event_rates",
      "cohort_position",
      "compare_windows",
      "convert_unit",
      "coverage",
      "gbd_estimate",
      "gbd_population",
      "gbd_profile",
      "range_position",
      "rhythm_irregularity",
      "show_my_day",
      "show_my_period",
      "trend",
      "values_around_event",
    ]);
  });

  test("withoutDisabledTools drops only the tools of disabled sources", () => {
    const kept = withoutDisabledTools(tools, ["guidelines", "cohort-analytics"]);
    expect(Object.keys(kept)).toEqual([
      "list_subjects",
      "subject_window",
      "observations_for_subject",
      "latest_by_loinc",
      "summary_stats",
      "gbd_population",
      "knowledge_search",
    ]);
    expect(kept.list_subjects).toBe("tool:list_subjects");
    expect(Object.keys(withoutDisabledTools(tools, []))).toEqual([...CHAT_TOOL_NAMES]);
    expect(withoutDisabledTools({ unowned: 1 }, ["gbd"])).toEqual({ unowned: 1 });
  });

  test("group counts and switches use only sources usable on this server", () => {
    const all = () => true;
    const noCohort = (id: string) => id !== "cohort-records" && id !== "cohort-analytics";
    expect(groupOnCount(group("reference"), ["guidelines"], all)).toEqual({
      on: 1,
      total: 2,
    });
    expect(groupOnCount(group("cohort"), [], noCohort)).toEqual({ on: 0, total: 0 });

    const off = setGroupEnabled([], group("reference"), false, all);
    expect(off).toEqual(["guidelines", "opentwin-knowledge"]);
    expect(setGroupEnabled(off, group("reference"), true, all)).toEqual([]);
    // An unusable source keeps its stored setting when its group is switched.
    expect(setGroupEnabled(["cohort-records"], group("cohort"), true, noCohort)).toEqual([
      "cohort-records",
      "cohort-analytics",
    ]);
  });

  test("analytics depend on cohort records", () => {
    expect(normaliseDisabledSources(["cohort-records"])).toEqual([
      "cohort-records",
      "cohort-analytics",
    ]);
    expect(setSourceEnabled([], "cohort-records", false)).toEqual([
      "cohort-records",
      "cohort-analytics",
    ]);
    // Turning analytics back on brings records with it.
    expect(
      setSourceEnabled(
        ["cohort-records", "cohort-analytics", "gbd"],
        "cohort-analytics",
        true,
      ),
    ).toEqual(["gbd", "gbd-online"]);
    // Records alone can come back on while analytics stay off.
    expect(
      setSourceEnabled(["cohort-records", "cohort-analytics"], "cohort-records", true),
    ).toEqual(["cohort-analytics"]);
    expect([...disabledToolNames(["cohort-records"])].sort()).toEqual([
      "baseline_deviation",
      "cohort_event_rates",
      "cohort_position",
      "compare_windows",
      "conditions_timeline",
      "convert_unit",
      "coverage",
      "latest_by_loinc",
      "list_subjects",
      "medications_timeline",
      "observations_for_subject",
      "range_position",
      "rhythm_irregularity",
      "show_my_day",
      "show_my_period",
      "subject_window",
      "summary_stats",
      "trend",
      "values_around_event",
    ]);
  });

  test("the wearable tools belong to their own source, in both data modes' toggles", () => {
    expect([...disabledToolNames(["wearable-analytics"])].sort()).toEqual([
      "cross_source_compare",
      "hrv_trend",
      "resting_hr_trend",
      "sleep_summary",
      "training_load",
    ]);
    expect(group("wearables").sources.map((source) => source.id)).toEqual([
      "wearable-analytics",
    ]);
    expect(normaliseDisabledSources(["cohort-records"])).not.toContain(
      "wearable-analytics",
    );
  });

  test("setSourceEnabled toggles one id without duplicates", () => {
    const off = ["gbd", "gbd-online"] as const;
    expect(setSourceEnabled(["gbd"], "gbd", false)).toEqual([...off]);
    expect(setSourceEnabled(["gbd"], "guidelines", false)).toEqual([
      "guidelines",
      ...off,
    ]);
    // On here, still off online, even when the list named only the figures.
    expect(setSourceEnabled(["gbd", "guidelines"], "gbd", true)).toEqual([
      "guidelines",
      "gbd-online",
    ]);
  });
});
