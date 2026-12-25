import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { type AtlasOrganCue } from "../../replay/replay-organ-cues";
import { OrganEffectsCaption } from "./your-day-vitals-panel";

const cues: AtlasOrganCue[] = [
  {
    effect: "sweep",
    groups: ["liver"],
    color: "#fff",
    intensity: 0.8,
    label: "Synthetic sweep",
  },
];
const caption = (playing: boolean, shown = cues) =>
  renderToStaticMarkup(
    <OrganEffectsCaption cues={shown} playing={playing} zone="UTC" range />,
  );
const live = (html: string) =>
  html.match(/<p[^>]*aria-live="polite"[^>]*>(.*?)<\/p>/)?.[1];

test("the caption is read out when the replay stops, not at every change while it plays", () => {
  // The lines show either way; the one live region stays and is filled when paused.
  expect(caption(true)).toContain("Synthetic sweep");
  expect(live(caption(true))).toBe("");
  expect(live(caption(false))).toBe("Synthetic sweep");
  expect(caption(true).match(/aria-live/g)).toHaveLength(1);
});

test("with nothing to say, the live region is still there, empty", () => {
  const html = caption(false, []);
  expect(live(html)).toBe("");
  expect(html).not.toContain("Synthetic");
});

test("the caption is drawn over the 3D stage, not below the page's charts", async () => {
  // Below the charts it sat behind the pinned replay bar, where nobody saw it.
  const panel = await Bun.file(
    new URL("./your-day-vitals-panel.tsx", import.meta.url),
  ).text();
  expect(panel).toMatch(/<TwinStageCaption>\s*<OrganEffectsCaption/);
  const stage = await Bun.file(
    new URL("../../twin-hero-stage.tsx", import.meta.url),
  ).text();
  expect(stage).toMatch(/ref=\{setCaption\}\s*className="pointer-events-none absolute/);
});
