import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { SYSTEM_LABEL } from "./anatomy/anatomy-copy";
import { TwinKitCards } from "./twin-kit-cards";

test("each organ system stands above its own card", () => {
  const value = { value: 60, usual: 58, day: "2026-10-27" };
  const html = renderToStaticMarkup(
    <TwinKitCards
      kit={null}
      demo={false}
      measured={{ resting: value, hrv: value, score: value, steps: value }}
    />,
  );
  const order = [
    ...html.matchAll(
      /<article aria-label="([^"]+)"|<p class="[^"]*font-mono text-xs">([^<]+)<\/p>/g,
    ),
  ].map(([, card, system]) => card ?? system);
  expect(order).toEqual([
    SYSTEM_LABEL.cardiovascular,
    "Resting heart rate",
    SYSTEM_LABEL.nervous,
    "HRV",
    SYSTEM_LABEL.nervous,
    "Sleep: Score",
    SYSTEM_LABEL.musculoskeletal,
    "Steps",
  ]);
});
