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
const caption = (playing: boolean) =>
  renderToStaticMarkup(
    <OrganEffectsCaption cues={cues} playing={playing} zone="UTC" range />,
  );

test("the caption is read out when the replay stops, not at every change while it plays", () => {
  expect(caption(true)).toContain('aria-live="off"');
  expect(caption(false)).toContain('aria-live="polite"');
  expect(caption(true)).toContain("Synthetic sweep");
});
