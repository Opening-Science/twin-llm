import { type MouseEvent, type PointerEvent as Pointer } from "react";

/** How far a finger moves on a number before it is a drag and no longer a tap. */
export const DRAG_PX = 6;

/** The element around the picture and its numbers; the controls that turn the organ listen on its canvas. */
const PICTURE = "[data-organ-picture]";

type Press = Readonly<{ x: number; y: number }>;

/**
 * Lets a drag that begins on a number turn the organ. The numbers lie over the
 * picture and take the finger, so without this the organ stands still wherever a
 * drag happens to begin on one. A press that stays put is a tap and opens the
 * name; one that moves is handed to the picture, which turns from there on.
 */
export const dragThrough = () => {
  const presses = new Map<number, Press>();
  let dragged = false;
  return {
    onPointerDown: (event: Pointer<HTMLElement>) => {
      if (event.isPrimary) dragged = false;
      presses.set(event.pointerId, { x: event.clientX, y: event.clientY });
      // A quick mouse leaves the number before it counts as a drag; its moves still come here.
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: Pointer<HTMLElement>) => {
      const press = presses.get(event.pointerId);
      if (!press) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_PX) return;
      presses.delete(event.pointerId);
      dragged = true;
      const canvas = event.currentTarget.closest(PICTURE)?.querySelector("canvas");
      canvas?.dispatchEvent(
        new PointerEvent("pointerdown", {
          pointerId: event.pointerId,
          pointerType: event.pointerType,
          isPrimary: event.isPrimary,
          button: 0,
          buttons: event.buttons,
          clientX: event.clientX,
          clientY: event.clientY,
          bubbles: true,
        }),
      );
    },
    onPointerUp: (event: Pointer<HTMLElement>) => {
      presses.delete(event.pointerId);
    },
    onPointerCancel: (event: Pointer<HTMLElement>) => {
      presses.delete(event.pointerId);
    },
    /** The click a browser may still send after a drag must not open the name. */
    onClickCapture: (event: MouseEvent<HTMLElement>) => {
      // A click from the keyboard has no press before it (`detail` 0) and always counts.
      if (dragged && event.detail > 0) event.stopPropagation();
      dragged = false;
    },
  };
};
