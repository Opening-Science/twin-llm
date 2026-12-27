import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { withoutTags } from "@/infrastructure/without-tags";

import type { WearableStatus } from "./use-wearable-status";
import { WearableList } from "./wearable-slash";

const status = (configured: boolean, connected: boolean): WearableStatus => ({
  configured,
  connected,
  linkedAt: null,
  lastSyncAt: null,
  signedIn: true,
});

const render = (oura: WearableStatus | null): readonly string[] => {
  const html = renderToStaticMarkup(
    <WearableList oura={oura} whoop={null} googleHealth={null} onClose={() => {}} />,
  );
  return html.match(/<li>.*?<\/li>/g)!;
};

describe("WearableList", () => {
  test("lists the three devices, each unavailable one disabled and saying so", () => {
    const rows = render(null);
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toContain("disabled=");
      expect(withoutTags(row)).toContain("Unavailable in this workspace");
    }
  });

  test("a device that can be linked can be pressed", () => {
    expect(render(status(true, false))[0]).not.toContain("disabled=");
  });

  test("a linked device says so in words, even with its keys gone", () => {
    const row = render(status(false, true))[0]!;
    expect(row).not.toContain("disabled=");
    expect(withoutTags(row)).toContain("linked");
  });
});
