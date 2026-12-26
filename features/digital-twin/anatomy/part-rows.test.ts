import { describe, expect, test } from "bun:test";

import { HIGHLIGHT_HIDDEN } from "./anatomy-copy";
import { type AnatomyState, initialAnatomyState } from "./anatomy-state";
import { highlightOptions } from "./highlight-options";
import { hasSystemsOnly, partRows, partsNote } from "./part-rows";

const load: AnatomyState["load"] = {
  kind: "ready",
  presentLayers: ["organs"],
  systems: ["digestive"],
  partSystems: ["digestive"],
  groups: [
    { key: "liver", label: "Liver" },
    { key: "heart", label: "Heart" },
  ],
  parts: [{ layer: "organs", system: "digestive", group: "liver" }],
  anchor: "hips",
  fitOk: true,
};

describe("partRows", () => {
  test("organs by name, then body systems, with the Highlight menu's own values", () => {
    const rows = partRows(load);
    expect(rows.map((row) => [row.label, row.group])).toEqual([
      ["Heart", "Organs"],
      ["Liver", "Organs"],
      ["Digestive", "Body systems"],
    ]);
    const values = highlightOptions(load).map((option) => option.value);
    expect(rows.every((row) => values.includes(row.id))).toBe(true);
  });

  test("an atlas of whole systems lists only those; none loaded lists nothing", () => {
    expect(partRows({ ...load, groups: [] }).map((row) => row.label)).toEqual([
      "Digestive",
    ]);
    expect(partRows({ kind: "idle" })).toEqual([]);
  });
});

test("only a loaded atlas without organs is one of systems only", () => {
  expect(hasSystemsOnly({ ...load, groups: [] })).toBe(true);
  expect(hasSystemsOnly(load)).toBe(false);
  expect(hasSystemsOnly({ kind: "idle" })).toBe(false);
});

describe("partsNote", () => {
  const lit: AnatomyState = {
    ...initialAnatomyState,
    load,
    highlight: { kind: "groups", ids: ["liver"] },
  };
  test("only when a switch hides the lit part", () => {
    expect(partsNote(lit)).toBeNull();
    expect(partsNote({ ...lit, hiddenSystems: ["digestive"] })).toBe(HIGHLIGHT_HIDDEN);
    expect(partsNote({ ...lit, load: { kind: "idle" } })).toBeNull();
  });
});
