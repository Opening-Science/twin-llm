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

  test("Connectors uses the switch that asks; Get started and Settings ask the same question", () => {
    expect(source("features/connectors/live-sources-card.tsx")).toContain(
      "<LiveLookupSwitch",
    );
    // Both screens draw the feature groups, which ask before a lookup turns on.
    expect(source("features/onboarding/onboarding-step-views.tsx")).toContain(
      "<FeatureGroups",
    );
    expect(source("features/settings/settings-screen.tsx")).toContain("<FeatureGroups");
    expect(source("infrastructure/feature-switch-view.ts")).toContain(
      "liveLookupConfirmText(source)",
    );
    const groups = source("infrastructure/feature-groups.tsx");
    expect(groups).toContain('from "./ui-kit/confirm-step"');
    expect(groups).toContain("if (on && row.confirmOn !== null) setConfirming(row.id);");
  });
  test("while another lookup's save runs, Turn on waits too", () => {
    // Pressing Turn on during another save could show this switch off although
    // it was stored, if that other save failed.
    expect(source("infrastructure/live-lookup-switch.tsx")).toContain("busy={disabled}");
    expect(source("features/connectors/live-sources-card.tsx")).toContain(
      "disabled={!canSave || pending}",
    );
    expect(source("features/settings/settings-screen.tsx")).toContain("busy={pending}");
    const groups = source("infrastructure/feature-groups.tsx");
    expect(groups).toContain("disabled={busy || confirming}");
    expect(groups).toContain("busy={busy}");
  });
});
