import { expect, test } from "bun:test";

import { type AtlasOrganCue } from "../replay/replay-organ-cues";
import { drawnGlowCueLists, drawnOrganCueLists } from "./drawn-cues";

const cue = (groups: string[]): AtlasOrganCue => ({
  effect: "sweep",
  groups,
  color: "#fff",
  intensity: 1,
  label: "synthetic",
});
const lists = [
  { chartId: "protein", cues: [cue(["liver"])] },
  { chartId: "sodium", cues: [cue(["kidney"]), cue(["liver"])] },
];

test("only effects on organs the body has are drawn, so only those are captioned", () => {
  expect(drawnOrganCueLists(lists, new Set(["liver"]), false)).toEqual([
    { chartId: "protein", cues: [cue(["liver"])] },
    { chartId: "sodium", cues: [cue(["liver"])] },
  ]);
  expect(drawnOrganCueLists(lists, new Set(["liver", "kidney"]), false)).toEqual(lists);
});

test("BodyParts3D (no organ groups) or no atlas yet draws none", () => {
  expect(drawnOrganCueLists(lists, new Set(), false)).toEqual([]);
  expect(drawnOrganCueLists(lists, undefined, false)).toEqual([]);
});

test("taken apart, the effects, the caption and the dots wait, glow included", () => {
  expect(drawnOrganCueLists(lists, new Set(["liver", "kidney"]), true)).toEqual([]);
  expect(drawnGlowCueLists(lists, true)).toEqual([]);
  expect(drawnGlowCueLists(lists, false)).toBe(lists);
});
