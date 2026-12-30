import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  type FeatureViewFacts,
  HIDDEN_FEATURES_NOTE,
} from "@/infrastructure/feature-switch-view";
import { NO_CHOICES } from "@/infrastructure/feature-switches";
import { SWITCHED_SOURCE_IDS } from "@/infrastructure/knowledge-sources";
import {
  LIVE_SOURCES,
  LIVE_SOURCES_LOCAL_ONLY_NOTE,
} from "@/infrastructure/live-sources";

import { FeaturesStep, LOOKUPS_OFF_HERE, PurposeStep } from "./onboarding-step-views";
import { EMPTY_ANSWERS } from "./onboarding-steps";

const purpose = (demo: boolean) =>
  renderToStaticMarkup(
    createElement(PurposeStep, {
      answers: EMPTY_ANSWERS,
      dataModeNote: "",
      demo,
      onToggleRole: () => undefined,
      onDataChoice: () => undefined,
    }),
  );

const radios = (markup: string) => markup.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];

describe("the purpose step's data choices (#477)", () => {
  test("without synthetic people the demo is not offered at all", () => {
    const markup = purpose(false);
    expect(radios(markup)).toHaveLength(1);
    expect(markup).not.toContain("Explore the synthetic demo cohort");
    expect(markup).not.toContain("disabled");
    expect(markup).toContain("Use my own data");
  });

  test("with synthetic people both can be picked", () => {
    const markup = purpose(true);
    expect(radios(markup)).toHaveLength(2);
    expect(radios(markup).every((radio) => !radio.includes("disabled"))).toBe(true);
  });
});

const available = Object.fromEntries(
  SWITCHED_SOURCE_IDS.map((id) => [id, { available: true, note: null }]),
) as FeatureViewFacts["availability"];

const features = (
  localOnly: boolean,
  availability: FeatureViewFacts["availability"] = available,
  setUp: FeatureViewFacts["setUp"] = { voice: true, statistics: true, specialists: true },
) =>
  renderToStaticMarkup(
    createElement(FeaturesStep, {
      stores: NO_CHOICES,
      facts: {
        limits: { localOnly, appMode: false },
        signedIn: true,
        availability,
        gbd: "imported",
        setUp,
      },
      onChange: () => undefined,
    }),
  );

const switches = (markup: string) => markup.match(/role="switch"/g) ?? [];

/** The note as React writes it into markup, with its apostrophe escaped. */
const HIDDEN_NOTE = HIDDEN_FEATURES_NOTE.replaceAll("'", "&#x27;");

describe("the features step (#1257)", () => {
  test("lists the groups that have a working switch, each with how many are on", () => {
    const markup = features(false);
    for (const label of ["Your health data", "What chat may use", "Goes online"]) {
      expect(markup).toContain(label);
    }
    expect(markup).toContain("0 of 2 on");
    expect(markup).toContain("9 of 10 on");
    expect(markup).toContain("0 of 3 on");
    expect(markup).not.toContain("Your Twin");
    expect(switches(markup)).toHaveLength(15);
    expect(markup.match(/aria-expanded="false"/g)).toHaveLength(3);
    expect(markup).not.toContain(HIDDEN_NOTE);
  });

  test("a lookup says who receives what and what is never sent", () => {
    const markup = features(false);
    for (const source of LIVE_SOURCES) {
      expect(markup).toContain(`Sent to ${source.recipient}`.replaceAll("&", "&amp;"));
    }
    expect(markup).toContain("Never sent:");
  });

  test("the step says that everything online starts off, usage statistics included", () => {
    const markup = features(false);
    expect(markup).toContain("Everything under \u201cGoes online\u201d stays off until");
    expect(markup).toContain("Usage statistics");
    expect(markup).not.toContain("Nothing goes online");
  });

  test("a service that is not set up here has no switch and no claim about it", () => {
    const markup = features(false, available, {
      voice: false,
      statistics: false,
      specialists: false,
    });
    expect(switches(markup)).toHaveLength(12);
    expect(markup).not.toContain("Usage statistics");
    expect(markup).not.toContain("Specialists");
    expect(markup.split(HIDDEN_NOTE)).toHaveLength(2);
  });

  test("in local-only mode one line stands for every lookup, with no group", () => {
    const markup = features(true);
    expect(markup).not.toContain("Goes online");
    expect(LOOKUPS_OFF_HERE).toBe(
      "Online lookups are off on this server: local-only mode sends nothing to public databases.",
    );
    expect(LIVE_SOURCES_LOCAL_ONLY_NOTE.toLowerCase()).toBe(
      LOOKUPS_OFF_HERE.slice("Online lookups are ".length).toLowerCase(),
    );
    expect(markup.split(LOOKUPS_OFF_HERE)).toHaveLength(2);
    expect(features(false)).toContain("under \u201cGoes online\u201d stays off until");
    expect(markup).not.toContain("Safe default");
    expect(markup).toContain("Anchor reference intervals");
    expect(switches(markup)).toHaveLength(12);
    expect(markup).not.toContain(HIDDEN_NOTE);
  });

  test("what this machine cannot use is one quiet line, never a greyed-out row", () => {
    const markup = features(false, {
      ...available,
      gbd: { available: false, note: "No figures imported yet" },
    });
    expect(markup).not.toContain("World disease figures");
    expect(markup).not.toContain("No figures imported yet");
    expect(markup.split(HIDDEN_NOTE)).toHaveLength(2);
    expect(switches(markup)).toHaveLength(14);
  });
});
