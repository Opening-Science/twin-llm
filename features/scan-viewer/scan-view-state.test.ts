import { describe, expect, test } from "bun:test";

import { escapeClosesView, pickOrgan, viewAfter } from "./scan-view-state";

const key = (k: string, defaultPrevented = false) => ({ key: k, defaultPrevented });

describe("opening and closing View", () => {
  test("the View button opens it with focus on ‹", () => {
    expect(viewAfter(false, "view")).toEqual({ open: true, focus: "back" });
  });

  test("the View button again, ‹ or Escape close it and put focus back on the View button", () => {
    for (const press of ["view", "back", "escape"] as const) {
      expect(viewAfter(true, press)).toEqual({ open: false, focus: "view-button" });
    }
  });

  test("Escape or ‹ with View closed change nothing and move no focus", () => {
    expect(viewAfter(false, "escape")).toEqual({ open: false, focus: null });
    expect(viewAfter(false, "back")).toEqual({ open: false, focus: null });
  });
});

describe("Escape", () => {
  test("closes an open View, whether pressed in the face or on the View button", () => {
    // Both places call the same rule; the View button passes its own key events to it.
    expect(escapeClosesView(key("Escape"), true)).toBe(true);
  });

  test("does nothing with View closed, for other keys, or once handled", () => {
    expect(escapeClosesView(key("Escape"), false)).toBe(false);
    expect(escapeClosesView(key("Enter"), true)).toBe(false);
    expect(escapeClosesView(key("Escape", true), true)).toBe(false);
  });
});

describe("picking an organ", () => {
  const box = (w: number): [number, number][][] => [
    [
      [0, 0],
      [w, 0],
      [w, w],
      [0, w],
    ],
  ];
  const outlines = {
    axial: {
      "2": { liver: box(4) },
      "5": { liver: box(9), spleen: box(2) },
      "7": { liver: box(6) },
    },
  };

  test("jumps to the slice where the organ is largest", () => {
    expect(pickOrgan(null, "liver", outlines, "axial")).toEqual({
      selected: "liver",
      slice: 5,
    });
    expect(pickOrgan("liver", "spleen", outlines, "axial")).toEqual({
      selected: "spleen",
      slice: 5,
    });
  });

  test("picking it again lets it go and stays on the slice", () => {
    expect(pickOrgan("liver", "liver", outlines, "axial")).toEqual({
      selected: null,
      slice: null,
    });
  });

  test("selects without a jump before the outlines load or where it is never outlined", () => {
    expect(pickOrgan(null, "liver", null, "axial")).toEqual({
      selected: "liver",
      slice: null,
    });
    expect(pickOrgan(null, "kidney_left", outlines, "axial")).toEqual({
      selected: "kidney_left",
      slice: null,
    });
    expect(pickOrgan(null, "liver", outlines, "coronal")).toEqual({
      selected: "liver",
      slice: null,
    });
  });
});
