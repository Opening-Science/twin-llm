"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

/**
 * A sheet that rises from the bottom of a phone screen, on the native
 * `<dialog>`: it traps focus, Escape closes it, and focus returns to what
 * opened it. A tap on the dimmed page outside closes it too (`closedby`). Open and shut
 * follow `open`; the dialog's own close tells the caller through `onClose`.
 *
 * `children` may be a function of the dialog element, for a popover inside
 * that has to be drawn in the dialog (the top layer) to be seen and reached.
 * While such a popover is open, Escape closes the popover only.
 *
 * `modal={false}` docks it instead (the View sheet over the body): no dimmed page and no
 * trap, so the body above stays in sight and can still be turned; Escape still closes it.
 * `title` adds a handle and a heading beside the close button.
 */
export const BottomSheet = ({
  open,
  onClose,
  label,
  closeLabel,
  children,
  modal = true,
  title,
}: Readonly<{
  open: boolean;
  onClose: () => void;
  /** The sheet's accessible name, e.g. the card it holds. */
  label: string;
  closeLabel: string;
  /** false: docked, no dimming and no focus trap. */
  modal?: boolean;
  /** A visible heading, with a handle above it. */
  title?: string;
  children: ReactNode | ((dialog: HTMLDialogElement | null) => ReactNode);
}>) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [dialogElement, setDialogElement] = useState<HTMLDialogElement | null>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (modal) dialog.showModal();
      else dialog.show();
    }
    if (!open && dialog.open) dialog.close();
  }, [open, modal]);
  // A docked sheet gets no cancel event from the browser: Escape inside it closes it here.
  useEffect(() => {
    const dialog = ref.current;
    if (modal || !open || !dialog) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    dialog.addEventListener("keydown", onKey);
    return () => dialog.removeEventListener("keydown", onKey);
  }, [modal, open, onClose]);
  return (
    <dialog
      ref={(element) => {
        ref.current = element;
        setDialogElement(element);
      }}
      aria-label={label}
      className={modal ? "bottom-sheet" : "bottom-sheet bottom-sheet-docked"}
      onClose={onClose}
      onCancel={(event) => {
        // An open popover inside takes this Escape; the sheet stays.
        if (event.currentTarget.querySelector("[data-radix-popper-content-wrapper]"))
          event.preventDefault();
      }}
      // A tap on the dimmed page outside closes it, as Escape does (native `closedby`).
      {...(modal ? { closedby: "any" } : {})}
    >
      <div className="bottom-sheet-body">
        {title ? <span aria-hidden="true" className="bottom-sheet-handle" /> : null}
        <div className="flex items-center gap-2">
          {title ? <h2 className="text-base font-semibold">{title}</h2> : null}
          <button
            type="button"
            className="bg-muted text-muted-foreground hover:text-foreground focus-visible:outline-ring ml-auto grid size-8 place-items-center rounded-md focus-visible:outline-2"
            aria-label={closeLabel}
            onClick={onClose}
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        {open
          ? typeof children === "function"
            ? children(dialogElement)
            : children
          : null}
      </div>
    </dialog>
  );
};
