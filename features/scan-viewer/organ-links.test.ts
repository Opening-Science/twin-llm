import { describe, expect, test } from "bun:test";

import { parseManifest } from "./manifest";
import { organLinks } from "./organ-links";
import { phantomManifest } from "./phantom";

const organs = (() => {
  const parsed = parseManifest(phantomManifest());
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.manifest.organs;
})();

const hrefs = {
  liver: "/digital-twin?focus=liver&subject=demo",
  kidney: "/digital-twin?focus=kidney&subject=demo",
  heart: "/digital-twin?focus=heart&subject=demo",
  pancreas: "/digital-twin?focus=pancreas&subject=demo",
};

describe("organ links on the demo body", () => {
  test("one per organ the body page can light, in the scan's order", () => {
    // The phantom: liver, spleen (no twin organ), right kidney (not in the scan), heart (cut off).
    expect(organLinks(organs, hrefs)).toEqual([
      { organ: "liver", label: "Liver", href: hrefs.liver },
      { organ: "heart", label: "Heart", href: hrefs.heart },
    ]);
  });

  test("both kidneys give one Kidneys link", () => {
    const kidneys = organs
      .filter((o) => o.key === "liver")
      .flatMap((liver) => [
        { ...liver, key: "kidney_left", label: "Left kidney", twin_organ: "kidney" },
        { ...liver, key: "kidney_right", label: "Right kidney", twin_organ: "kidney" },
      ]);
    expect(organLinks(kidneys, hrefs)).toEqual([
      { organ: "kidney", label: "Kidneys", href: hrefs.kidney },
    ]);
  });

  test("no link for an organ the body page does not know, or without an address", () => {
    const odd = organs.map((o) => ({ ...o, twin_organ: "spleen" }));
    expect(organLinks(odd, hrefs)).toEqual([]);
    expect(organLinks(organs, {})).toEqual([]);
  });
});
