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

test("while the replay has organ effects, the caption keeps its place", async () => {
  const { ReplayProvider } = await import("../../replay/replay-provider");
  const { ReplayOrganEffectsCaption } = await import("./your-day-vitals-panel");
  const { yourDayReplayFixtures } = await import("../data/your-day-replay-demo");
  const { selection } = yourDayReplayFixtures().find(
    ({ selection }) => selection.day === "2026-10-27",
  )!;
  const lists = [
    {
      chartId: "synthetic",
      selection,
      cues: [
        { ...cues[0]!, color: "#ffffff", startMs: 0, endMs: Number.MAX_SAFE_INTEGER },
      ],
    },
  ];
  const render = (reserve: boolean, organCueLists = lists) =>
    renderToStaticMarkup(
      <ReplayProvider selection={selection} organCueLists={organCueLists}>
        <ReplayOrganEffectsCaption range={false} reserve={reserve} />
      </ReplayProvider>,
    );
  expect(render(true)).toContain("Synthetic sweep");
  expect(render(true)).toContain("min-h-16");
  // No organ effects in the replay: no reserved space.
  expect(render(false, [])).not.toContain("min-h-16");
  expect(render(false, [])).not.toContain("Synthetic sweep");
});
