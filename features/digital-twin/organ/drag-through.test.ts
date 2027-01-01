import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { CLICK_MS, DRAG_PX, dragThrough } from "./drag-through";

type Drag = ReturnType<typeof dragThrough>;
type Finger = Readonly<{ id: number; x: number; y: number }>;

/** The test runner has no browser: this is as much of a pointer event as the controls read. */
class FingerEvent extends Event {
  readonly pointerType = "touch";
  readonly button = 0;
  readonly pointerId: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly pageX: number;
  readonly pageY: number;
  constructor(type: string, init: PointerEventInit) {
    super(type);
    this.pointerId = init.pointerId ?? 0;
    this.clientX = this.pageX = init.clientX ?? 0;
    this.clientY = this.pageY = init.clientY ?? 0;
  }
}
const real = globalThis.PointerEvent;
beforeEach(() => {
  globalThis.PointerEvent = FingerEvent as unknown as typeof PointerEvent;
});
afterEach(() => {
  globalThis.PointerEvent = real;
});

/** A picture with the real controls, and numbers over it that use `dragThrough`. */
const picture = () => {
  const page = new EventTarget();
  const canvas = Object.assign(new EventTarget(), {
    ownerDocument: page,
    getRootNode: () => page,
    style: {},
    clientHeight: 400,
    clientWidth: 400,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    setPointerCapture: () => undefined,
    releasePointerCapture: () => undefined,
  });
  const camera = new PerspectiveCamera();
  camera.position.set(0, 0, 2);
  const controls = new OrbitControls(camera, canvas as unknown as HTMLElement);
  const sent: FingerEvent[] = [];
  canvas.addEventListener("pointerdown", (event) => sent.push(event as FingerEvent));
  const drag = dragThrough();
  const number = {
    setPointerCapture: () => undefined,
    closest: () => ({ querySelector: () => canvas }),
  };
  const init = ({ id, x, y }: Finger) => ({ pointerId: id, clientX: x, clientY: y });
  const asReact = (finger: Finger, stop: () => void = () => undefined) =>
    ({
      ...init(finger),
      pointerType: "touch",
      isPrimary: finger.id === 1,
      buttons: 1,
      currentTarget: number,
      nativeEvent: { stopImmediatePropagation: stop },
    }) as unknown as Parameters<Drag["onPointerDown"]>[0];
  let turned = 0;
  let last = camera.position.clone();
  const note = () => {
    turned = Math.max(turned, last.angleTo(camera.position));
    last = camera.position.clone();
  };
  return {
    camera,
    sent,
    down: (on: "number" | "picture", finger: Finger) => {
      if (on === "number") drag.onPointerDown(asReact(finger));
      else canvas.dispatchEvent(new FingerEvent("pointerdown", init(finger)));
      note();
    },
    /** A move reaches the number, if it began there, and then the page, unless it was stopped. */
    move: (on: "number" | "picture", finger: Finger) => {
      let stopped = false;
      if (on === "number") {
        drag.onPointerMove(
          asReact(finger, () => {
            stopped = true;
          }),
        );
      }
      if (!stopped) page.dispatchEvent(new FingerEvent("pointermove", init(finger)));
      note();
    },
    /** The end of a finger the picture has. */
    up: (finger: Finger): number => {
      const event = new FingerEvent("pointerup", init(finger));
      canvas.dispatchEvent(event);
      page.dispatchEvent(event);
      return event.timeStamp;
    },
    /** Whether a click reaches the number and opens its name. */
    opens: ({ detail = 1, timeStamp = 0 } = {}): boolean => {
      let stopped = false;
      drag.onClickCapture({
        detail,
        timeStamp,
        stopPropagation: () => {
          stopped = true;
        },
      } as unknown as Parameters<Drag["onClickCapture"]>[0]);
      return !stopped;
    },
    /** The furthest the camera went round the organ in one move, in degrees. */
    furthest: () => (turned / Math.PI) * 180,
    controls,
  };
};

describe("one finger on a number", () => {
  test("opens the name when it stays put, even if it trembles", () => {
    const at = picture();
    at.down("number", { id: 1, x: 100, y: 200 });
    at.move("number", { id: 1, x: 100 + DRAG_PX - 1, y: 200 });
    expect(at.sent).toEqual([]);
    expect(at.furthest()).toBe(0);
    expect(at.opens()).toBe(true);
  });

  test("turns the organ when it moves, and opens no name", () => {
    const at = picture();
    at.down("number", { id: 1, x: 100, y: 200 });
    for (let x = 105; x <= 200; x += 5) at.move("number", { id: 1, x, y: 200 });
    expect(at.sent).toHaveLength(1);
    // 90 of the canvas's 400 pixels are 81 degrees; the first few went into telling drag from tap.
    const round = (new Vector3(0, 0, 1).angleTo(at.camera.position) / Math.PI) * 180;
    expect(round).toBeGreaterThan(75);
    expect(round).toBeLessThan(90);
    expect(at.opens()).toBe(false);
    const end = at.up({ id: 1, x: 200, y: 200 });
    expect(at.opens({ timeStamp: end + 1 })).toBe(false);
  });

  test("opens the name again soon after a drag, and always from the keyboard", () => {
    const at = picture();
    at.down("number", { id: 1, x: 100, y: 200 });
    at.move("number", { id: 1, x: 140, y: 200 });
    const end = at.up({ id: 1, x: 140, y: 200 });
    expect(at.opens({ detail: 0, timeStamp: end + 1 })).toBe(true);
    // No press before it, as some screen readers click.
    expect(at.opens({ timeStamp: end + CLICK_MS + 1 })).toBe(true);
    at.down("number", { id: 1, x: 100, y: 200 });
    expect(at.opens({ timeStamp: end + 1 })).toBe(true);
  });
});

describe("two fingers", () => {
  const places = ["picture", "number"] as const;
  for (const first of places) {
    for (const second of places) {
      // The second finger nearly still, 1 pixel for the first one's 4, is the case that made the organ jump.
      for (const slow of [4, 1]) {
        test(`pinch without a jump: ${first}, then ${second}, second moves ${slow} of 4`, () => {
          const at = picture();
          at.down(first, { id: 1, x: 125, y: 200 });
          at.down(second, { id: 2, x: 275, y: 200 });
          for (let step = 1; step <= 20; step += 1) {
            at.move(first, { id: 1, x: 125 - 4 * step, y: 200 });
            at.move(second, { id: 2, x: 275 + slow * step, y: 200 });
          }
          expect(at.sent).toHaveLength(2);
          expect(at.furthest()).toBeLessThan(6);
          // It is a pinch: the organ comes nearer.
          expect(at.camera.position.distanceTo(at.controls.target)).toBeLessThan(2);
        });
      }
    }
  }
});
