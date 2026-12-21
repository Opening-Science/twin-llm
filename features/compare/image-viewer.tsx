"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef } from "react";

import {
  closeViewer,
  fitViewer,
  hasNext,
  hasPrevious,
  nextImage,
  openViewer,
  positionLabel,
  previousImage,
  type ViewerState,
  viewerKey,
} from "./image-viewer-model";

const ROUND_BUTTON =
  "bg-background/90 text-foreground hover:bg-muted focus-visible:outline-ring grid size-10 place-items-center rounded-full border border-border focus-visible:outline-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-40";

/**
 * One of a prompt's images shown as large as the window allows, on the
 * native `<dialog>` as `BottomSheet` is: it traps focus, Escape closes it
 * and focus goes back to the thumbnail that opened it. A click on the
 * dimmed page outside closes it too. With several images it says which one
 * this is and steps between them with the buttons or the arrow keys. The
 * pictures are the `data:` URLs this tab already holds; nothing is stored
 * or sent.
 */
export const ImageViewer = ({
  sources,
  state,
  onChange,
}: Readonly<{
  /** Each image's `data:` URL, in order. */
  sources: readonly string[];
  state: ViewerState;
  onChange: (state: ViewerState) => void;
}>) => {
  const ref = useRef<HTMLDialogElement>(null);
  const shown = fitViewer(state, sources.length);
  const open = shown !== null;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const close = () => onChange(closeViewer());

  // Arrow keys step, and a click on the dialog itself (its backdrop, not its
  // content) closes it where the browser has no `closedby`. Listened for on
  // the element.
  const index = shown?.index ?? -1;
  const count = shown?.count ?? 0;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const now = openViewer(index, count);
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const next = viewerKey(now, event.key);
      if (next === now) return;
      event.preventDefault();
      onChange(next);
    };
    const onClick = (event: globalThis.MouseEvent) => {
      if (event.target === dialog) onChange(closeViewer());
    };
    dialog.addEventListener("keydown", onKeyDown);
    dialog.addEventListener("click", onClick);
    return () => {
      dialog.removeEventListener("keydown", onKeyDown);
      dialog.removeEventListener("click", onClick);
    };
  }, [index, count, onChange]);
  const position = positionLabel(shown);
  const several = shown !== null && shown.count > 1;

  return (
    <dialog
      ref={ref}
      aria-label={position === null ? "Enlarged image" : `Enlarged image, ${position}`}
      className="m-auto max-h-none max-w-none bg-transparent p-0 backdrop:bg-black/80"
      onClose={close}
      // A click on the dimmed page outside closes it, as Escape does (native `closedby`).
      {...{ closedby: "any" }}
    >
      {shown === null ? null : (
        <div className="flex max-h-[100dvh] max-w-[100vw] flex-col items-center gap-2 p-3">
          <div className="flex w-full items-center justify-between gap-3">
            <p aria-live="polite" className="text-sm font-medium text-white">
              {position ?? ""}
            </p>
            <button
              type="button"
              aria-label="Close"
              className={ROUND_BUTTON}
              onClick={close}
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          {/* A data URL held in memory; next/image would add nothing here. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={sources[shown.index]}
            alt={position ?? "Image 1"}
            className="max-h-[calc(100dvh-8rem)] max-w-[calc(100vw-1.5rem)] rounded-md object-contain"
          />
          {several ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Previous image"
                aria-disabled={!hasPrevious(shown)}
                className={ROUND_BUTTON}
                onClick={() => onChange(previousImage(shown))}
              >
                <ChevronLeft aria-hidden="true" className="size-5" />
              </button>
              <button
                type="button"
                aria-label="Next image"
                aria-disabled={!hasNext(shown)}
                className={ROUND_BUTTON}
                onClick={() => onChange(nextImage(shown))}
              >
                <ChevronRight aria-hidden="true" className="size-5" />
              </button>
            </div>
          ) : null}
        </div>
      )}
    </dialog>
  );
};
