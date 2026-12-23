import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  LIVE_SOURCES,
  LIVE_SOURCES_LOCAL_ONLY_NOTE,
} from "@/infrastructure/live-sources";

import { LiveSourcesList, PurposeStep } from "./onboarding-step-views";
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

const liveSources = (localOnly: boolean) =>
  renderToStaticMarkup(
    createElement(LiveSourcesList, { enabled: [], localOnly, onChange: () => undefined }),
  );

const rows = (markup: string) => markup.match(/<li[^>]*>.*?<\/li>/g) ?? [];

describe("live public lookups on the sources step", () => {
  test("in local-only mode one line stands for every lookup, with no list", () => {
    const markup = liveSources(true);
    expect(rows(markup)).toHaveLength(0);
    expect(markup.split(LIVE_SOURCES_LOCAL_ONLY_NOTE)).toHaveLength(2);
    expect(markup).not.toContain('role="switch"');
    for (const source of LIVE_SOURCES) expect(markup).not.toContain(source.description);
  });

  test("otherwise each source has its switch and no note", () => {
    const markup = liveSources(false);
    expect(markup).not.toContain(LIVE_SOURCES_LOCAL_ONLY_NOTE);
    expect(markup.match(/role="switch"/g)).toHaveLength(LIVE_SOURCES.length);
  });
});
