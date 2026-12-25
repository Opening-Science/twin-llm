import { describe, expect, test } from "bun:test";

import {
  OVERVIEW_LINK,
  OVERVIEW_PERIOD_LABEL,
  overviewEmptyText,
  overviewNoSnapshotText,
} from "./overview-copy";

describe("wearables overview copy", () => {
  test("with no wearable linked, it says how to link one", () => {
    expect(overviewEmptyText({ anyConfigured: true })).toBe(
      "No wearable is linked yet. Link Oura, WHOOP or Google Health under Customize\u00a0·\u00a0Connectors, and its daily, weekly and monthly cards show here.",
    );
  });

  test("never names app keys or settings: those stay on Connectors", () => {
    expect(overviewEmptyText({ anyConfigured: false })).toBe(
      overviewEmptyText({ anyConfigured: true }),
    );
    expect(overviewEmptyText({ anyConfigured: false })).not.toMatch(/key|env|setup/i);
  });

  test("in the Mac app with no wearable to link yet, it says linking is coming", () => {
    expect(overviewEmptyText({ anyConfigured: false, appMode: true })).toBe(
      "Linking Oura, WHOOP or Google Health is coming soon to the Mac app. Their daily, weekly and monthly cards will show here.",
    );
    expect(overviewEmptyText({ anyConfigured: true, appMode: true })).toBe(
      overviewEmptyText({ anyConfigured: true }),
    );
  });

  test("a linked wearable with nothing synced says so, by name", () => {
    expect(overviewNoSnapshotText("whoop")).toBe(
      "WHOOP is linked, but nothing is synced yet. Refresh it under Customize\u00a0·\u00a0Connectors.",
    );
  });

  test("the link and the period switch", () => {
    expect(OVERVIEW_LINK).toEqual({
      href: "/customize/connectors",
      label: "Link a wearable",
    });
    expect(OVERVIEW_PERIOD_LABEL).toBe("Period");
  });
});
