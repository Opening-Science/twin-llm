"use client";

import { Dialog } from "radix-ui";
import { type ReactNode, useState, useSyncExternalStore } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/infrastructure/ui-kit/popover";
import { BELOW_TABLET } from "@/infrastructure/ui-kit/screens";

/**
 * A note under a dashboard card, behind a question: "How accurate is this?"
 * or "How is this worked out?".
 *
 * The toggle sits under the card, not inside it: the kit card hides a
 * picture chart's body from screen readers, and this text must stay
 * readable. The note opens over the page, never in the grid, so no card
 * moves: a popover anchored to the toggle from `md` up, a bottom sheet on a
 * phone. Both are Radix: the toggle stays a button with `aria-expanded`,
 * Escape closes, and focus goes back to the toggle.
 */

/** Below `md`, where the dashboard is one column and the note opens as a sheet. */
const PHONE = BELOW_TABLET;

const subscribe = (listener: () => void) => {
  const media = window.matchMedia(PHONE);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
};

const usePhone = (): boolean =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false,
  );

const Toggle = ({ title, label }: { readonly title: string; readonly label: string }) => (
  <>
    {title}
    <span className="sr-only"> {label}</span>
  </>
);

const TOGGLE_CLASS =
  "text-muted-foreground hover:text-foreground hover:bg-muted/60 mt-1 rounded-md px-3 py-1.5 text-left text-xs font-medium";

export const CardDisclosure = ({
  title,
  label,
  children,
}: {
  /** The question on the toggle, "How accurate is this?". */
  readonly title: string;
  /** The card's label, so each toggle has its own name for a screen reader. */
  readonly label: string;
  readonly children: ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  const phone = usePhone();
  if (phone) {
    return (
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger type="button" className={TOGGLE_CLASS}>
          <Toggle title={title} label={label} />
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="bg-background/70 fixed inset-0 z-50" />
          <Dialog.Content
            aria-describedby={undefined}
            className="border-border bg-popover text-popover-foreground fixed inset-x-0 bottom-0 z-50 max-h-[80dvh] overflow-y-auto rounded-t-xl border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] outline-hidden"
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <Dialog.Title className="font-sans text-sm font-medium">
                {title} <span className="text-muted-foreground font-normal">{label}</span>
              </Dialog.Title>
              <Dialog.Close
                type="button"
                className="text-muted-foreground hover:text-foreground -mt-1 rounded-md px-2 py-1 text-xs font-medium"
              >
                Close
              </Dialog.Close>
            </div>
            {children}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger type="button" className={TOGGLE_CLASS}>
        <Toggle title={title} label={label} />
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        collisionPadding={16}
        aria-label={`${title} ${label}`}
        className="max-h-[var(--radix-popover-content-available-height)] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto p-4"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
};
