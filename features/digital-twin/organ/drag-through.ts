import { type MouseEvent, type PointerEvent as Pointer } from "react";

/** How far a finger moves on a number before it is a drag and no longer a tap. */
export const DRAG_PX = 6;

/** How long after the end of a drag a click still belongs to it. */
export const CLICK_MS = 300;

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
  /** Clicks before this moment belong to a drag. */
  let clickFrom = 0;
  return {
    onPointerDown: (event: Pointer<HTMLElement>) => {
      if (event.isPrimary) clickFrom = 0;
      presses.set(event.pointerId, { x: event.clientX, y: event.clientY });
      // A quick mouse leaves the number before it counts as a drag; its moves still come here.
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: Pointer<HTMLElement>) => {
      const press = presses.get(event.pointerId);
      if (!press) return;
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_PX) {
        // While another finger turns the organ, the controls listen on the document and
        // take every move for one of theirs: this finger's, unknown to them, would make
        // the organ jump. React listens on the document too, and did so first, so only
        // stopping the other listeners there keeps the move from them.
        event.nativeEvent.stopImmediatePropagation();
        return;
      }
      presses.delete(event.pointerId);
      const canvas = event.currentTarget.closest(PICTURE)?.querySelector("canvas");
      if (!canvas) return;
      // From here the canvas gets this finger, its end included.
      clickFrom = Infinity;
      const { pointerId } = event;
      const onEnd = (end: PointerEvent) => {
        if (end.pointerId !== pointerId) return;
        clickFrom = end.timeStamp + CLICK_MS;
        canvas.removeEventListener("pointerup", onEnd);
        canvas.removeEventListener("pointercancel", onEnd);
      };
      canvas.addEventListener("pointerup", onEnd);
      canvas.addEventListener("pointercancel", onEnd);
      canvas.dispatchEvent(
        new PointerEvent("pointerdown", {
          pointerId,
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
      if (event.detail > 0 && event.timeStamp < clickFrom) event.stopPropagation();
    },
  };
};
