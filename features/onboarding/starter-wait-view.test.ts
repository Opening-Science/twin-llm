import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { StarterWaitView } from "./starter-wait-view";

const render = (elapsedMs: number) =>
  renderToStaticMarkup(
    createElement(StarterWaitView, {
      wait: { step: "writing", reasoning: "Sleep first, then HRV." },
      elapsedMs,
      onSkip: () => undefined,
    }),
  );

const liveRegions = (markup: string) =>
  markup.match(/<[^>]*role="status"[^>]*>[^<]*<\/[a-z]+>/g) ?? [];

describe("the starter wait for a screen reader", () => {
  test("only the step's name is live, so the ticking seconds are never read out", () => {
    const markup = render(12_000);
    expect(liveRegions(markup)).toEqual([
      '<p role="status" class="sr-only">Writing three questions…</p>',
    ]);
    expect(markup).toContain('aria-hidden="true" class="metric');
  });

  test("a new second changes nothing a screen reader hears", () => {
    expect(liveRegions(render(12_000))).toEqual(liveRegions(render(13_000)));
  });
});
