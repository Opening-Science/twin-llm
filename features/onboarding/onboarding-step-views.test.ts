import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  LIVE_SOURCES,
  LIVE_SOURCES_LOCAL_ONLY_NOTE,
} from "@/infrastructure/live-sources";

import { LiveSourcesList, PurposeStep } from "./onboarding-step-views";
import { DEMO_MISSING_HINT, EMPTY_ANSWERS } from "./onboarding-steps";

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
  test("without synthetic people the demo cannot be picked and says why", () => {
    const markup = purpose(false);
    const [demo, own] = radios(markup);
    expect(demo).toContain("disabled");
    expect(own).not.toContain("disabled");
    expect(markup).toContain(DEMO_MISSING_HINT);
  });

  test("with synthetic people both can be picked", () => {
    const markup = purpose(true);
    expect(radios(markup).every((radio) => !radio.includes("disabled"))).toBe(true);
    expect(markup).not.toContain(DEMO_MISSING_HINT);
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
