import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { BodySlicesContext } from "@/features/digital-twin/body-slices";
import { parseManifest, pictureOf } from "@/features/scan-viewer/manifest";
import { phantomManifest } from "@/features/scan-viewer/phantom";

import { SlicesOnBody } from "./slices-on-body";

const scans = (() => {
  const parsed = parseManifest(phantomManifest());
  if (!parsed.ok) throw new Error(parsed.reason);
  return [pictureOf(parsed.manifest)];
})();

const draw = (organsHere: boolean) =>
  renderToStaticMarkup(
    createElement(
      BodySlicesContext.Provider,
      {
        value: {
          organ: "liver",
          organsHere,
          at: 1,
          shown: true,
          leave: () => undefined,
        },
      },
      createElement(SlicesOnBody, { scans }),
    ),
  );
const organs = (html: string) =>
  html.match(/<button[^>]*data-body-view="organs"[^>]*>/)?.[0] ?? "";

describe("the switch above Slices on Body", () => {
  test("offers Organs only where the body has organs to go back to", () => {
    expect(organs(draw(true))).not.toBe("");
    expect(organs(draw(true))).not.toContain("disabled");
    expect(organs(draw(false))).toContain("disabled");
    expect(draw(false)).toMatch(
      /<button[^>]*data-body-view="slices"[^>]*aria-pressed="true"/,
    );
  });

  test("draws nothing outside the Body page", () => {
    expect(renderToStaticMarkup(createElement(SlicesOnBody, { scans }))).toBe("");
  });
});
