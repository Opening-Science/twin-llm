import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { DRAG_PX, dragThrough } from "./drag-through";

type Drag = ReturnType<typeof dragThrough>;
type Sent = Readonly<{ type: string; init: PointerEventInit }>;

const real = globalThis.PointerEvent;
let sent: Sent[] = [];

// The test runner has no browser: this keeps what the canvas would be sent.
beforeEach(() => {
  sent = [];
  globalThis.PointerEvent = class {
    constructor(
      readonly type: string,
      readonly init: PointerEventInit,
    ) {}
  } as unknown as typeof PointerEvent;
});
afterEach(() => {
  globalThis.PointerEvent = real;
});

const number = {
  setPointerCapture: () => undefined,
  closest: () => ({
    querySelector: () => ({ dispatchEvent: (event: Sent) => sent.push(event) }),
  }),
};
const at = (x: number, y = 0, pointerId = 1) =>
  ({
    pointerId,
    pointerType: "touch",
    isPrimary: pointerId === 1,
    buttons: 1,
    clientX: x,
    clientY: y,
    currentTarget: number,
  }) as unknown as Parameters<Drag["onPointerDown"]>[0];

/** Whether a click after what happened reaches the number and opens its name. */
const opens = (drag: Drag, detail = 1): boolean => {
  let stopped = false;
  drag.onClickCapture({
    detail,
    stopPropagation: () => {
      stopped = true;
    },
  } as unknown as Parameters<Drag["onClickCapture"]>[0]);
  return !stopped;
};

describe("a finger on a number", () => {
  test("opens the name when it stays put, even if it trembles", () => {
    const drag = dragThrough();
    drag.onPointerDown(at(100));
    drag.onPointerMove(at(100 + DRAG_PX - 1));
    drag.onPointerUp(at(100 + DRAG_PX - 1));
    expect(sent).toEqual([]);
    expect(opens(drag)).toBe(true);
  });

  test("turns the organ when it moves, and opens no name", () => {
    const drag = dragThrough();
    drag.onPointerDown(at(100));
    drag.onPointerMove(at(110, 4));
    drag.onPointerMove(at(130, 9));
    // Handed over once; from there the picture follows the finger by itself.
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: "pointerdown",
      init: { pointerId: 1, pointerType: "touch", button: 0, clientX: 110, clientY: 4 },
    });
    expect(opens(drag)).toBe(false);
  });

  test("opens the name again on the tap after a drag, and always from the keyboard", () => {
    const drag = dragThrough();
    drag.onPointerDown(at(100));
    drag.onPointerMove(at(140));
    expect(opens(drag, 0)).toBe(true);
    drag.onPointerDown(at(100));
    drag.onPointerMove(at(140));
    drag.onPointerDown(at(100));
    drag.onPointerUp(at(100));
    expect(opens(drag)).toBe(true);
  });

  test("hands over each of two fingers, so a pinch works too", () => {
    const drag = dragThrough();
    drag.onPointerDown(at(100, 0, 1));
    drag.onPointerDown(at(200, 0, 2));
    drag.onPointerMove(at(90, 0, 1));
    drag.onPointerMove(at(210, 0, 2));
    expect(sent.map((event) => event.init.pointerId)).toEqual([1, 2]);
  });
});
