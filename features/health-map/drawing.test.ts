import { describe, expect, test } from "bun:test";

import { syntheticPersonMap } from "@/packages/health-map/synthetic-person";
import type { MapLink } from "@/packages/health-map/shape";

import { DAILY_QUESTIONS, questionSteps } from "./daily-questions";
import {
  answerDrawing,
  clashes,
  type Drawing,
  hasArrow,
  nearestIsOwn,
  RING_PHONE,
  RING_WIDE,
  ringDrawing,
  rowOrder,
  segmentCrossesBox,
  shortAmount,
} from "./drawing";
import { screenView } from "./map-screen-model";

const map = syntheticPersonMap();

const answerOf = (index: number) => {
  const question = DAILY_QUESTIONS[index]!;
  const steps = questionSteps(map, question);
  const dots = [
    ...new Map(
      steps.flatMap((step) => [step.from, step.to]).map((d) => [d.id, d]),
    ).values(),
  ];
  return {
    question,
    steps,
    drawing: answerDrawing(
      dots,
      steps.map((step) => step.link),
    ),
  };
};

// The SVG scales as one picture, so a clash-free layout in drawing units is
// clash-free at 1440 px and at 375 px alike.
const everyDot = (drawing: Drawing) => drawing.dots.map((each) => each.dot.id);
const linked = (drawing: Drawing) =>
  everyDot(drawing).every((id) =>
    drawing.links.some((each) => each.link.from === id || each.link.to === id),
  );

describe("the answer's drawing", () => {
  test("for every question: no label touches a line, an arrowhead or another label", () => {
    DAILY_QUESTIONS.forEach((question, index) => {
      expect([question.id, clashes(answerOf(index).drawing)]).toEqual([question.id, []]);
    });
  });

  test("draws exactly the answer's links, every one of them, between linked dots", () => {
    DAILY_QUESTIONS.forEach((question, index) => {
      const { steps, drawing } = answerOf(index);
      expect([question.id, drawing.links.map((each) => each.link.id).sort()]).toEqual([
        question.id,
        steps.map((step) => step.link.id).sort(),
      ]);
      expect([question.id, linked(drawing)]).toEqual([question.id, true]);
    });
  });

  test("each link joins neighbours in the row, so no line runs past a dot", () => {
    DAILY_QUESTIONS.forEach((question, index) => {
      const { drawing } = answerOf(index);
      const xs = new Map(drawing.dots.map((each) => [each.dot.id, each.x]));
      const sorted = [...xs.values()].sort((a, b) => a - b);
      for (const { link } of drawing.links) {
        const a = sorted.indexOf(xs.get(link.from)!);
        const b = sorted.indexOf(xs.get(link.to)!);
        expect([question.id, link.id, Math.abs(a - b)]).toEqual([
          question.id,
          link.id,
          1,
        ]);
      }
    });
  });

  test("every line with a size carries its amount", () => {
    DAILY_QUESTIONS.forEach((question, index) => {
      for (const { link, amount } of answerOf(index).drawing.links) {
        if (shortAmount(link) !== null) {
          expect([question.id, link.id, amount?.lines.join(" ")]).toEqual([
            question.id,
            link.id,
            shortAmount(link) ?? undefined,
          ]);
        }
      }
    });
  });

  test("the shared dot of two links sits in the middle", () => {
    const { drawing } = answerOf(0);
    const order = [...drawing.dots].sort((a, b) => a.x - b.x).map((each) => each.dot.id);
    expect(order[1]).toBe("sleep-length");
  });
});

describe("the whole view's drawing", () => {
  test("for each view, wide and phone: no label touches a line, an arrowhead or another label", () => {
    for (const fit of [RING_WIDE, RING_PHONE]) {
      for (const view of ["daily", "body"] as const) {
        const shown = screenView(map, view);
        expect([view, fit, clashes(ringDrawing(shown.dots, shown.links, fit))]).toEqual([
          view,
          fit,
          [],
        ]);
      }
    }
  });

  test("wide and phone: every amount sits nearest its own line", () => {
    for (const fit of [RING_WIDE, RING_PHONE]) {
      for (const view of ["daily", "body"] as const) {
        const shown = screenView(map, view);
        const drawing = ringDrawing(shown.dots, shown.links, fit);
        for (const each of drawing.links) {
          if (each.amount === null) continue;
          expect([view, each.link.id, nearestIsOwn(drawing, each, each.amount)]).toEqual([
            view,
            each.link.id,
            true,
          ]);
        }
      }
    }
  });

  test("the phone ring is narrower, so its text is larger on a small screen", () => {
    const shown = screenView(map, "daily");
    expect(ringDrawing(shown.dots, shown.links, RING_PHONE).width).toBeLessThan(
      ringDrawing(shown.dots, shown.links, RING_WIDE).width * 0.75,
    );
  });

  test("arrows only on measured links that compare something, pointing at what was measured", () => {
    for (const view of ["daily", "body"] as const) {
      const shown = screenView(map, view);
      const drawing = ringDrawing(shown.dots, shown.links);
      for (const each of drawing.links) {
        expect([each.link.id, each.arrow]).toEqual([
          each.link.id,
          each.link.kind === "measured" && each.link.id !== "scan-march~liver",
        ]);
        if (!each.arrow) continue;
        // The line stops at the edge of its `to` dot, where the arrowhead sits.
        const to = drawing.dots.find((dot) => dot.dot.id === each.link.to)!;
        expect(Math.round(Math.hypot(each.x2 - to.x, each.y2 - to.y))).toBe(10);
      }
    }
    expect(hasArrow({ kind: "research", window: null })).toBe(false);
    const day = { start: "2026-03-12", end: "2026-03-12" };
    expect(hasArrow({ kind: "measured", window: day })).toBe(false);
  });

  test("for each view: every drawn dot has a line", () => {
    for (const view of ["daily", "body"] as const) {
      const shown = screenView(map, view);
      expect([view, linked(ringDrawing(shown.dots, shown.links))]).toEqual([view, true]);
    }
  });

  test("wide and phone: every Daily life line carries its amount", () => {
    const shown = screenView(map, "daily");
    for (const fit of [RING_WIDE, RING_PHONE]) {
      for (const { link, amount } of ringDrawing(shown.dots, shown.links, fit).links) {
        expect([fit, link.id, amount === null]).toEqual([
          fit,
          link.id,
          shortAmount(link) === null,
        ]);
      }
    }
  });
});

describe("the pieces", () => {
  test("an amount is short enough for a line", () => {
    const sized = (size: string | null) => ({ ...map.links[0]!, size }) as MapLink;
    expect(shortAmount(sized("38 minutes shorter (12 days against 29)"))).toBe(
      "38 min shorter",
    );
    expect(shortAmount(sized("3 beats per minute lower (56 against 59)"))).toBe(
      "3 bpm lower",
    );
    expect(shortAmount(sized(null))).toBeNull();
    expect(
      shortAmount(sized("about 22% fewer per 1 mmol/L lower (26 trials)")),
    ).toBeNull();
  });

  test("a segment crosses a box it passes through, not one beside it", () => {
    const box = { x: 10, y: 10, width: 10, height: 10 };
    expect(segmentCrossesBox(0, 15, 30, 15, box)).toBe(true);
    expect(segmentCrossesBox(0, 0, 30, 0, box)).toBe(false);
  });

  test("a row puts linked dots side by side", () => {
    const [a, b, c] = map.dots;
    const link = (x: string, y: string) => ({
      ...map.links[0]!,
      id: `${x}~${y}`,
      from: x,
      to: y,
    });
    const order = rowOrder([a!, b!, c!], [link(a!.id, c!.id), link(c!.id, b!.id)]);
    expect(order.map((dot) => dot.id)).toEqual([a!.id, c!.id, b!.id]);
  });
});
