import { describe, expect, test } from "bun:test";

import {
  LABEL_LINE_PX,
  labelRoom,
  LABEL_COLUMN_PX,
  LABEL_EDGE_PX,
  LABEL_LINE_MIN_PX,
  LABEL_NAME_MIN_PX,
  LABEL_ROW_PX,
  organLabels,
  placeLabels,
  spreadDots,
  type LabelScreen,
  type OrganLabel,
} from "./organ-labels";

const labels: readonly OrganLabel[] = [
  { id: "kidney", text: "Kidney", side: "left", href: null },
  { id: "majorcalyx", text: "Major calyx", side: "right", href: "/major" },
  { id: "minorcalyx", text: "Minor calyx", side: "right", href: "/minor" },
  { id: "renalpelvis", text: "Renal pelvis", side: "right", href: "/pelvis" },
];

const screen = (dots: LabelScreen["dots"], width = 900, height = 600): LabelScreen => ({
  dots,
  width,
  height,
});

describe("the names on an organ's picture", () => {
  test("name the organ on the left and what lies in it on the right", () => {
    const made = organLabels([
      { group: "kidney", label: "Kidney", count: 1, href: null },
      { group: "ureter", label: "Ureter", count: 1, href: "/digital-twin/organ/ureter" },
    ]);
    expect(made).toEqual([
      { id: "kidney", text: "Kidney", side: "left", href: null },
      {
        id: "ureter",
        text: "Ureter",
        side: "right",
        href: "/digital-twin/organ/ureter",
      },
    ]);
  });

  test("stand level with their dots, at the two sides of the picture", () => {
    const placed = placeLabels(
      labels,
      screen([
        { id: "kidney", x: 380, y: 300 },
        { id: "majorcalyx", x: 450, y: 200 },
        { id: "renalpelvis", x: 470, y: 330 },
      ]),
    );
    const at = (id: string) => placed.find((label) => label.id === id)!;
    expect(at("kidney").dot).toEqual({ x: 380, y: 300 });
    expect(at("kidney").end).toEqual({ x: LABEL_EDGE_PX + LABEL_COLUMN_PX, y: 300 });
    expect(at("majorcalyx").end).toEqual({
      x: 900 - LABEL_EDGE_PX - LABEL_COLUMN_PX,
      y: 200,
    });
    expect(at("renalpelvis").end.y).toBe(330);
    // The names keep what the page said of them.
    expect(at("renalpelvis").href).toBe("/pelvis");
    expect(at("kidney").side).toBe("left");
  });

  test("leave out a part the camera does not see", () => {
    const placed = placeLabels(labels, screen([{ id: "kidney", x: 380, y: 300 }]));
    expect(placed.map((label) => label.id)).toEqual(["kidney"]);
  });

  test("move apart where two dots are closer than a row, top to bottom", () => {
    const placed = placeLabels(
      labels,
      screen([
        { id: "renalpelvis", x: 470, y: 305 },
        { id: "minorcalyx", x: 460, y: 300 },
        { id: "majorcalyx", x: 450, y: 296 },
      ]),
    );
    expect(placed.map((label) => label.id)).toEqual([
      "majorcalyx",
      "minorcalyx",
      "renalpelvis",
    ]);
    expect(placed.map((label) => label.end.y)).toEqual([
      296,
      296 + LABEL_ROW_PX,
      296 + 2 * LABEL_ROW_PX,
    ]);
    // The dots stay on their parts.
    expect(placed.map((label) => label.dot.y)).toEqual([296, 300, 305]);
  });

  test("keep room for every line of a long name", () => {
    const long = "Ventral posterior lateral nucleus";
    const placed = placeLabels(
      [
        { id: "one", text: long, side: "right", href: null },
        { id: "two", text: long, side: "right", href: null },
        { id: "three", text: "Pulvinar", side: "right", href: null },
      ],
      screen([
        { id: "one", x: 460, y: 300 },
        { id: "two", x: 450, y: 301 },
        { id: "three", x: 450, y: 302 },
      ]),
    );
    const two = LABEL_ROW_PX + LABEL_LINE_PX;
    expect(placed.map((label) => label.end.y)).toEqual([
      300,
      300 + two,
      300 + two + (two + LABEL_ROW_PX) / 2,
    ]);
    expect(labelRoom("Pulvinar", 152)).toBe(LABEL_ROW_PX);
    expect(labelRoom("Amygdalohippocampal area", 152)).toBe(two);
    // One long word cannot break, however little room there is.
    expect(labelRoom("Amygdalohippocampal", 60)).toBe(LABEL_ROW_PX);
  });

  test("stay inside the picture at its top and bottom", () => {
    const lowest = 600 - LABEL_EDGE_PX - LABEL_ROW_PX / 2;
    const low = placeLabels(
      labels,
      screen([
        { id: "majorcalyx", x: 450, y: 590 },
        { id: "minorcalyx", x: 460, y: 596 },
      ]),
    );
    expect(low.map((label) => label.end.y)).toEqual([lowest - LABEL_ROW_PX, lowest]);
    const high = placeLabels(labels, screen([{ id: "majorcalyx", x: 450, y: 2 }]));
    expect(high[0]!.end.y).toBe(LABEL_EDGE_PX + LABEL_ROW_PX / 2);
  });

  test("move across where one side has more names than the picture is high", () => {
    const names = Array.from({ length: 14 }, (_, index) => `n${String(index)}`);
    const crowded = names.map((id, index) => ({
      id,
      text: id,
      side: index < 10 ? ("left" as const) : ("right" as const),
      href: null,
    }));
    // Ten on the left need 260 px; the picture has 208 for names.
    const placed = placeLabels(crowded, {
      dots: names.map((id, index) => ({
        id,
        x: index < 10 ? 300 + index : 500,
        y: 100 + index,
      })),
      width: 900,
      height: 208 + 2 * LABEL_EDGE_PX,
    });
    expect(placed.length).toBe(14);
    expect(placed.filter((label) => label.side === "left").length).toBe(8);
    // The two that crossed are those whose dots were nearest the other side.
    expect(
      placed
        .filter((label) => label.side === "right")
        .map((label) => label.id)
        .slice(0, 2),
    ).toEqual(["n8", "n9"]);
    placed.forEach((label) => {
      expect(label.end.y).toBeGreaterThanOrEqual(LABEL_EDGE_PX + LABEL_ROW_PX / 2);
      expect(label.end.y).toBeLessThanOrEqual(LABEL_EDGE_PX + 208 - LABEL_ROW_PX / 2);
    });
  });

  test("are left out, not cut off, where neither side has room", () => {
    const names = Array.from({ length: 9 }, (_, index) => `n${String(index)}`);
    const height = 3 * LABEL_ROW_PX + 2 * LABEL_EDGE_PX;
    const placed = placeLabels(
      names.map((id) => ({ id, text: id, side: "left", href: null })),
      { dots: names.map((id, index) => ({ id, x: 300, y: index })), width: 900, height },
    );
    expect(placed.length).toBe(6);
    placed.forEach((label) => {
      expect(label.end.y).toBeGreaterThanOrEqual(LABEL_EDGE_PX + LABEL_ROW_PX / 2);
      expect(label.end.y).toBeLessThanOrEqual(height - LABEL_EDGE_PX - LABEL_ROW_PX / 2);
    });
  });

  test("all stay on a narrow picture, where they are numbers on their dots", () => {
    const names = Array.from({ length: 16 }, (_, index) => `n${String(index)}`);
    const placed = placeLabels(
      names.map((id) => ({
        id,
        text: "Lateral posterior nucleus",
        side: "left",
        href: null,
      })),
      {
        dots: names.map((id, index) => ({ id, x: 170, y: index })),
        width: 343,
        height: 320,
      },
    );
    expect(placed.length).toBe(16);
  });

  test("take less room on a phone", () => {
    const placed = placeLabels(
      labels,
      screen(
        [
          // Far enough from the column that the line keeps its least length anyway.
          { id: "kidney", x: 140, y: 200 },
          { id: "majorcalyx", x: 170, y: 150 },
        ],
        300,
        480,
      ),
    );
    const column = 300 * 0.3;
    expect(placed.find((label) => label.id === "kidney")!.end.x).toBe(
      LABEL_EDGE_PX + column,
    );
    expect(placed.find((label) => label.id === "majorcalyx")!.end.x).toBe(
      300 - LABEL_EDGE_PX - column,
    );
  });
});

describe("a name's line", () => {
  test("is never shorter than its least, where the organ reaches into the names' column", () => {
    // A wide heart: its left flank lies inside the left column.
    const placed = placeLabels(labels, screen([{ id: "kidney", x: 150, y: 300 }]));
    const organ = placed.find((label) => label.id === "kidney")!;
    expect(organ.end.x).toBe(150 - LABEL_LINE_MIN_PX);
    expect(organ.dot.x - organ.end.x).toBeGreaterThanOrEqual(LABEL_LINE_MIN_PX);
  });

  test("still leaves a short name room at the picture's edge", () => {
    const placed = placeLabels(labels, screen([{ id: "kidney", x: 40, y: 300 }]));
    expect(placed.find((label) => label.id === "kidney")!.end.x).toBe(
      LABEL_EDGE_PX + LABEL_NAME_MIN_PX,
    );
  });
});

describe("numbered dots", () => {
  const apart = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y);

  test("move apart where two lie closer than a number is wide", () => {
    const moved = spreadDots(
      [
        { id: "a", x: 100, y: 100 },
        { id: "b", x: 110, y: 100 },
        { id: "c", x: 300, y: 300 },
      ],
      36,
    );
    expect(apart(moved[0]!, moved[1]!)).toBeGreaterThanOrEqual(36 - 0.001);
    // Each by half, away from the other; one far away stays.
    expect(moved[0]!.x).toBeCloseTo(87, 5);
    expect(moved[1]!.x).toBeCloseTo(123, 5);
    expect(moved[2]).toEqual({ id: "c", x: 300, y: 300 });
  });

  test("on the very same point part sideways", () => {
    const moved = spreadDots(
      [
        { id: "a", x: 50, y: 50 },
        { id: "b", x: 50, y: 50 },
      ],
      36,
    );
    expect(apart(moved[0]!, moved[1]!)).toBeCloseTo(36, 5);
    expect(moved[0]!.y).toBe(50);
  });

  test("settle a cluster of three", () => {
    const moved = spreadDots(
      [
        { id: "a", x: 100, y: 100 },
        { id: "b", x: 104, y: 102 },
        { id: "c", x: 98, y: 106 },
      ],
      36,
    );
    expect(apart(moved[0]!, moved[1]!)).toBeGreaterThan(30);
    expect(apart(moved[0]!, moved[2]!)).toBeGreaterThan(30);
    expect(apart(moved[1]!, moved[2]!)).toBeGreaterThan(30);
  });
});

test("the frontal lobe's two long names that take three lines each do not overlap", () => {
  const parts = [
    "Inferior frontal gyrus, opercular part",
    "Inferior frontal gyrus, triangular part",
  ];
  const placed = placeLabels(
    parts.map((text) => ({ id: text, text, side: "left", href: null })),
    {
      dots: parts.map((id, index) => ({ id, x: 370, y: 353 + index * 10 })),
      width: 793,
      height: 628,
    },
  );
  const [first, second] = placed;
  const room = labelRoom(parts[0]!, first!.end.x);
  expect(room).toBe(LABEL_ROW_PX + 2 * LABEL_LINE_PX);
  expect(second!.end.y - first!.end.y).toBeGreaterThanOrEqual(room);
});
