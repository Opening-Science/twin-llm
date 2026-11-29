"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

/**
 * A sheet that rises from the bottom of a phone screen, on the native
 * `<dialog>`: it traps focus, Escape closes it, and focus returns to what
 * opened it. A tap on the dimmed page outside closes it too (`closedby`). Open and shut
 * follow `open`; the dialog's own close tells the caller through `onClose`.
 */
export const BottomSheet = ({
  open,
  onClose,
  label,
  closeLabel,
  children,
}: Readonly<{
  open: boolean;
  onClose: () => void;
  /** The sheet's accessible name, e.g. the card it holds. */
  label: string;
  closeLabel: string;
  children: ReactNode;
}>) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className="bottom-sheet"
      onClose={onClose}
      // A tap on the dimmed page outside closes it, as Escape does (native `closedby`).
      {...{ closedby: "any" }}
    >
      <div className="bottom-sheet-body">
        <button
          type="button"
          className="bg-muted text-muted-foreground hover:text-foreground focus-visible:outline-ring ml-auto grid size-8 place-items-center rounded-md focus-visible:outline-2"
          aria-label={closeLabel}
          onClick={onClose}
        >
          <X aria-hidden="true" className="size-4" />
        </button>
        {open ? children : null}
      </div>
    </dialog>
  );
};
