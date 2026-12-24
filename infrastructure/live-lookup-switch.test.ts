import { describe, expect, test } from "bun:test";

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { LiveLookupSwitch } from "./live-lookup-switch";
import { LIVE_SOURCES, liveLookupConfirmText } from "./live-sources";

const ROOT = join(import.meta.dir, "..");
const source = (path: string) => readFileSync(join(ROOT, path), "utf8");

describe("one question before a live lookup is turned on", () => {
  test("the question says what goes where", () => {
    for (const lookup of LIVE_SOURCES) {
      const text = liveLookupConfirmText(lookup);
      expect(text).toStartWith(`Turn on live ${lookup.label} lookups?`);
      expect(text).toContain(`Sent to ${lookup.recipient}: ${lookup.sends}`);
    }
  });

  test("the switch starts with no question open", () => {
    const [lookup] = LIVE_SOURCES;
    if (lookup === undefined) throw new Error("no live source");
    const markup = renderToStaticMarkup(
      createElement(LiveLookupSwitch, {
        source: lookup,
        on: false,
        onChange: () => undefined,
      }),
    );
    expect(markup).toContain('role="switch"');
    expect(markup).not.toContain("Turn on live");
  });

  test("Connectors and Get started use the switch that asks; Settings asks the same question", () => {
    expect(source("features/connectors/live-sources-card.tsx")).toContain(
      "<LiveLookupSwitch",
    );
    expect(source("features/onboarding/onboarding-step-views.tsx")).toContain(
      "<LiveLookupSwitch",
    );
    expect(source("features/settings/settings-view.ts")).toContain(
      "confirmOn: liveLookupConfirmText(source)",
    );
    expect(source("features/settings/settings-screen.tsx")).toContain(
      'from "@/infrastructure/ui-kit/confirm-step"',
    );
  });
  test("while another lookup's save runs, Turn on waits too", () => {
    // Pressing Turn on during another save could show this switch off although
    // it was stored, if that other save failed.
    expect(source("infrastructure/live-lookup-switch.tsx")).toContain("busy={disabled}");
    expect(source("features/connectors/live-sources-card.tsx")).toContain(
      "disabled={!canSave || pending}",
    );
    const settings = source("features/settings/settings-screen.tsx");
    expect(settings).toContain("disabled={pending}");
    expect(settings).toContain("busy={disabled}");
  });
});
