import { describe, expect, test } from "bun:test";

import type { ScanManifest } from "./manifest";
import {
  afterPick,
  atSlice,
  bodyOrganOf,
  escapeClosesView,
  fromBody,
  pickOrgan,
  scanForOrgan,
  type ScanPlace,
  startPlace,
  viewAfter,
  withOutlines,
} from "./scan-view-state";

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

describe("the place in a scan, held by the page", () => {
  const plane = (count: number) =>
    ({ count }) as NonNullable<ScanManifest["planes"]["axial"]>;
  const organ = (key: string, twin_organ: string | null) =>
    ({ key, twin_organ }) as ScanManifest["organs"][number];
  const organs = [
    organ("liver", "liver"),
    organ("kidney_left", "kidney"),
    organ("kidney_right", "kidney"),
    organ("spleen", null),
  ];
  const scan = { organs, planes: { axial: plane(43), coronal: plane(80) } };
  const box = (w: number): [number, number][][] => [
    [
      [0, 0],
      [w, 0],
      [w, w],
    ],
  ];
  const outlines = {
    axial: { "3": { kidney_right: box(5) } },
    coronal: { "7": { kidney_right: box(5) } },
  };

  test("once the outlines are read, the organ picked by then is shown, not the first one", () => {
    const opened = startPlace(scan, "liver");
    const moved = afterPick(opened, "kidney_right", null);
    expect(withOutlines(moved, outlines).slices).toEqual({ axial: 3, coronal: 40 });
    const front = { ...moved, plane: "coronal" } as const;
    expect(withOutlines(front, outlines).slices).toEqual({ axial: 21, coronal: 7 });
    expect(withOutlines(opened, outlines).slices).toEqual(opened.slices);
    const none = startPlace(scan, null);
    expect(withOutlines(none, outlines)).toBe(none);
  });

  test("a reader who went to a slice before the outlines came stays there", () => {
    const moved = atSlice(afterPick(startPlace(scan, null), "kidney_right", null), 33);
    expect(withOutlines(moved, outlines)).toBe(moved);
    // Picked again after that, the jump is due again.
    const again = afterPick({ ...moved, organ: null }, "kidney_right", null);
    expect(withOutlines(again, outlines).slices.axial).toBe(3);
    // And done once: outlines read again move nothing.
    const shown = atSlice(withOutlines(again, outlines), 9);
    expect(withOutlines(shown, outlines)).toBe(shown);
  });

  test("starts on the middle slices, from above, with nothing picked", () => {
    expect(startPlace(scan, null)).toEqual({
      organ: null,
      plane: "axial",
      slices: { axial: 21, coronal: 40 },
    });
    // A scan prepared from the front only starts there.
    expect(startPlace({ organs, planes: { coronal: plane(80) } }, null).plane).toBe(
      "coronal",
    );
  });

  test("picks the twin's organ; an organ the scan or the twin has no name for picks none", () => {
    expect(startPlace(scan, "liver").organ).toBe("liver");
    expect(startPlace(scan, "brain").organ).toBeNull();
    expect(startPlace(scan, "spleen").organ).toBeNull();
  });

  test("keeps the side of a kidney, and the slice of the other direction", () => {
    const start = atSlice(startPlace(scan, null), 30);
    const picked = afterPick(start, "kidney_right", outlines);
    expect(picked).toEqual({
      organ: "kidney_right",
      plane: "axial",
      slices: { axial: 3, coronal: 40 },
    });
    // From the front it is still the right kidney, on that direction's own slice.
    const front = { ...picked, plane: "coronal" as const };
    expect(front.slices.coronal).toBe(40);
    expect(atSlice(front, 12).slices).toEqual({ axial: 3, coronal: 12 });
  });

  test("letting the organ go, or picking before the outlines came, stays on the slice", () => {
    const start = startPlace(scan, null);
    const early = afterPick(start, "kidney_right", null);
    expect(early).toEqual({ ...start, organ: "kidney_right", jumpDue: true });
    expect(afterPick(early, "kidney_right", outlines)).toEqual(start);
  });

  test("a named direction can be moved while the other is shown", () => {
    expect(atSlice(startPlace(scan, null), 5, "coronal").slices).toEqual({
      axial: 21,
      coronal: 5,
    });
  });
});

describe("one organ picked, on the body and on the slices", () => {
  const organ = (key: string, twin_organ: string | null, in_scan = true) =>
    ({ key, twin_organ, in_scan }) as ScanManifest["organs"][number];
  const organs = [
    organ("liver", "liver"),
    organ("kidney_right", "kidney", false),
    organ("kidney_left", "kidney"),
    organ("spleen", null),
  ];
  const place = (picked: string | null): ScanPlace => ({
    organ: picked,
    plane: "axial",
    slices: { axial: 21, coronal: 40 },
  });
  const outlines = {
    axial: {
      "3": {
        liver: [
          [
            [0, 0],
            [5, 0],
            [5, 5],
          ],
        ] as [number, number][][],
      },
    },
  };

  test("the body has one name for both kidneys and none for the spleen", () => {
    expect(bodyOrganOf(organs, "kidney_left")).toBe("kidney");
    expect(bodyOrganOf(organs, "spleen")).toBeNull();
    expect(bodyOrganOf(organs, null)).toBeNull();
  });

  test("the same organ again keeps its side and the slice", () => {
    const left = place("kidney_left");
    expect(fromBody(left, organs, "kidney", outlines)).toBe(left);
  });

  test("the spleen stays picked, as the body can show nothing for it", () => {
    const spleen = place("spleen");
    expect(fromBody(spleen, organs, null, outlines)).toBe(spleen);
  });

  test("another organ is picked where it is largest", () => {
    expect(fromBody(place("kidney_left"), organs, "liver", outlines)).toEqual({
      ...place("liver"),
      slices: { axial: 3, coronal: 40 },
    });
  });

  test("let go on the body, or not on this scan, it is let go here", () => {
    expect(fromBody(place("liver"), organs, null, outlines)).toEqual(place(null));
    expect(fromBody(place("liver"), organs, "lung", outlines)).toEqual(place(null));
  });

  test("a kidney that is in the scan is picked before one that is not", () => {
    expect(fromBody(place(null), organs, "kidney", null).organ).toBe("kidney_left");
    expect(startPlace({ organs, planes: {} }, "kidney").organ).toBe("kidney_left");
  });

  test("opens the scan that holds the organ, and keeps the open one if it does", () => {
    const heart = { id: "heart", organs: [organ("heart", "heart")] };
    const belly = { id: "belly", organs };
    const both = [belly, heart];
    expect(scanForOrgan(both, "heart", null)?.id).toBe("heart");
    expect(scanForOrgan(both, "liver", "heart")?.id).toBe("belly");
    expect(scanForOrgan(both, null, "heart")?.id).toBe("heart");
    // No scan has lungs: the open one stays.
    expect(scanForOrgan(both, "lung", "heart")?.id).toBe("heart");
    expect(scanForOrgan([], "liver", null)).toBeNull();
  });
});
