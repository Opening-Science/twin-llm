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

test("the caption keeps the place of every caption its replay will show", async () => {
  const { ReplayProvider } = await import("../../replay/replay-provider");
  const { ReplayOrganEffectsCaption } = await import("./your-day-vitals-panel");
  const { yourDayReplayFixtures } = await import("../data/your-day-replay-demo");
  const { selection } = yourDayReplayFixtures().find(
    ({ selection }) => selection.day === "2026-10-27",
  )!;
  const cue = (label: string, startMs: number, endMs: number) => ({
    ...cues[0]!,
    color: "#ffffff",
    label,
    startMs,
    endMs,
  });
  const render = (shown: ReturnType<typeof cue>[]) =>
    renderToStaticMarkup(
      <ReplayProvider
        selection={selection}
        organCueLists={
          shown.length ? [{ chartId: "synthetic", selection, cues: shown }] : []
        }
      >
        <ReplayOrganEffectsCaption range={false} />
      </ReplayProvider>,
    );
  const places = (html: string) =>
    html
      .split("<div")
      .filter((part) => part.includes("data-organ-effects-place"))
      .map((part) => {
        expect(part).toContain('aria-hidden="true"');
        expect(part).toContain("invisible");
        return [...part.matchAll(/<li>(.*?)<\/li>/g)].map(([, line]) => line);
      });
  // Long before the replay's day: nothing shows yet, and the place is already kept.
  const html = render([
    cue("Lungs 97 %", 0, 10),
    cue("Kidneys", 20, 40),
    cue("Liver", 30, 50),
    cue("Lungs 96 %", 60, 70),
  ]);
  expect(html).not.toContain("<section");
  // Effects that overlap are one taller caption; ones that differ in digits, one place.
  expect(places(html)).toEqual([["Lungs 97 %"], ["Kidneys"], ["Kidneys", "Liver"]]);
  // No organ effects in the replay: no place kept.
  expect(places(render([]))).toEqual([]);
  // What shows under the cursor is there to read, once, beside the unseen places.
  const showing = render([cue("Liver", 0, Number.MAX_SAFE_INTEGER)]);
  expect(showing.match(/<section/g)).toHaveLength(1);
  expect(places(showing)).toEqual([["Liver"]]);
});

test("in a range, ripples share a line and a day that loads later adds its caption's place", async () => {
  const { ReplayProvider } = await import("../../replay/replay-provider");
  const { ReplayOrganEffectsCaption } = await import("./your-day-vitals-panel");
  const { yourDayReplayFixtures } = await import("../data/your-day-replay-demo");
  const { selection } = yourDayReplayFixtures().find(
    ({ selection }) => selection.day === "2026-10-27",
  )!;
  const HOUR = 3_600_000;
  const sample = (label: string, day: string, clock: string) => {
    const at = Date.parse(`${day}T${clock}:00Z`);
    return {
      ...cues[0]!,
      effect: "ripple" as const,
      color: "#ffffff",
      label,
      at,
      startMs: at,
      endMs: at + 3 * HOUR,
    };
  };
  const render = (shown: ReturnType<typeof sample>[]) =>
    renderToStaticMarkup(
      <ReplayProvider
        selection={selection}
        span={{ start: "2026-10-27", end: "2026-11-20" }}
        organCueLists={[{ chartId: "synthetic", selection, cues: shown }]}
      >
        <ReplayOrganEffectsCaption range />
      </ReplayProvider>,
    );
  const places = (html: string) => html.match(/data-organ-effects-place/g)?.length ?? 0;
  const first = [
    sample("Sodium", "2026-10-27", "14:00"),
    sample("Potassium", "2026-10-27", "14:00"),
  ];
  const before = render(first);
  // One sample time is one line, and the note speaks of a range.
  expect(before).toMatch(/<li>Sampled at \d\d:\d\d: Sodium, Potassium<\/li>/);
  expect(before).toContain("three hours");
  expect(places(before)).toBe(1);
  // The same caption on another day needs no place of its own; a new one does.
  const again = sample("Sodium", "2026-11-15", "14:30");
  const alsoAgain = sample("Potassium", "2026-11-15", "14:30");
  expect(places(render([...first, again, alsoAgain]))).toBe(1);
  expect(places(render([...first, sample("SHBG", "2026-11-18", "09:00")]))).toBe(2);
});
