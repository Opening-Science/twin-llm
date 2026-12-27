"use client";

import { type RefObject, useReducer, useRef } from "react";

import { cn } from "@/infrastructure/ui";
import { ConfirmStep } from "@/infrastructure/ui-kit/confirm-step";
import { focusIfFree } from "@/infrastructure/ui-kit/focus-free";
import {
  Popover,
  PopoverAnchor,
  PopoverClose,
  PopoverContent,
} from "@/infrastructure/ui-kit/popover";
import {
  UNLINK_CANCEL,
  UNLINK_CONFIRM,
  UNLINK_IDLE,
  unlinkFailed,
  unlinkQuestion,
  type UnlinkState,
  unlinkStep,
} from "@/infrastructure/unlink-copy";

import type { WearableStatus } from "./use-wearable-status";

type WearableId = "oura" | "whoop" | "google-health";

type WearableListProps = {
  readonly oura: WearableStatus | null;
  readonly whoop: WearableStatus | null;
  readonly googleHealth: WearableStatus | null;
  readonly onClose: () => void;
};

type WearableSlashProps = WearableListProps & {
  readonly open: boolean;
  /** Where focus goes after Close, Escape or a linked device. */
  readonly returnFocus: RefObject<HTMLElement | null>;
};

const CheckMark = () => (
  <svg viewBox="0 0 16 16" className="size-3" fill="currentColor" aria-hidden>
    <path d="M6.4 11.3 3.3 8.2l1.1-1.1 2 2 5.2-5.2 1.1 1.1z" />
  </svg>
);

const rows: readonly {
  id: WearableId;
  label: string;
  hint: string;
  authorizeHref: string;
}[] = [
  {
    id: "oura",
    label: "Oura Ring",
    hint: "Sleep, readiness, HRV, activity",
    authorizeHref: "/api/oura/authorize",
  },
  {
    id: "whoop",
    label: "WHOOP",
    hint: "Recovery, strain, sleep performance",
    authorizeHref: "/api/whoop/authorize",
  },
  {
    id: "google-health",
    label: "Google Health",
    hint: "Fitbit-linked steps, sleep, HRV, activity",
    authorizeHref: "/api/google-health/authorize",
  },
];

const rowDetail = (params: {
  connected: boolean;
  configured: boolean;
  hint: string;
}): string => {
  if (params.connected) return "Linked — metrics available for this chat";
  if (!params.configured) return "Unavailable in this workspace";
  return params.hint;
};

/**
 * The devices, each with its state in words. A linked one closes the box, a
 * configured one starts its sign-in, and the others say they are unavailable.
 */
export const WearableList = ({
  oura,
  whoop,
  googleHealth,
  onClose,
}: WearableListProps) => {
  const statuses = { oura, whoop, "google-health": googleHealth };
  return (
    <ul className="p-1.5">
      {rows.map((row) => {
        const connected = Boolean(statuses[row.id]?.connected);
        const configured = Boolean(statuses[row.id]?.configured);
        const disabled = !connected && !configured;

        return (
          <li key={row.id}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                if (connected) onClose();
                else window.location.href = row.authorizeHref;
              }}
              className={cn(
                "flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors",
                disabled ? "opacity-45" : "hover:bg-muted",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-sm border",
                  connected
                    ? "border-foreground bg-foreground text-background"
                    : "border-input",
                )}
              >
                {connected ? <CheckMark /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-medium">
                  {row.label}
                  {connected ? (
                    <span className="text-muted-foreground text-caption font-normal tracking-wide uppercase">
                      linked
                    </span>
                  ) : null}
                </span>
                <span className="text-muted-foreground mt-0.5 block text-xs leading-snug">
                  {rowDetail({ connected, configured, hint: row.hint })}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
};

/**
 * What `/connect` opens over the prompt bar. A command opens it, so it has no
 * button of its own to press again: Close, Escape and a press outside close
 * it, on a phone too. After a press outside, focus stays where that press put
 * it, so no keyboard comes up and a text selection is kept. It must sit in a
 * positioned parent, whose top edge it opens from.
 */
export const WearableSlashMenu = ({
  open,
  returnFocus,
  onClose,
  ...devices
}: WearableSlashProps) => {
  const pressedOutside = useRef(false);
  return (
    <Popover open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <PopoverAnchor className="pointer-events-none absolute inset-x-0 top-0" />
      <PopoverContent
        side="top"
        collisionPadding={8}
        aria-label="Connectors"
        className="max-h-[var(--radix-popover-content-available-height)] overflow-y-auto shadow-md"
        onPointerDownOutside={() => {
          pressedOutside.current = true;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (!pressedOutside.current) focusIfFree(returnFocus.current);
          pressedOutside.current = false;
        }}
      >
        <div className="border-border flex items-start justify-between gap-2 border-b px-3 py-2">
          <div>
            <p className="text-eyebrow">Connectors</p>
            <p className="text-muted-foreground mt-0.5 text-xs leading-snug">
              Link a device so answers can cite your recent metrics.
            </p>
          </div>
          <PopoverClose className="text-muted-foreground hover:text-foreground -mt-1 -mr-1.5 shrink-0 rounded-md px-2 py-1 text-xs font-medium">
            Close
          </PopoverClose>
        </div>
        <WearableList {...devices} onClose={onClose} />
      </PopoverContent>
    </Popover>
  );
};

type WearableChipsProps = {
  readonly oura: WearableStatus | null;
  readonly whoop: WearableStatus | null;
  readonly googleHealth: WearableStatus | null;
  /** Each answers whether the wearable is now unlinked. */
  readonly onDisconnectOura?: () => Promise<boolean>;
  readonly onDisconnectWhoop?: () => Promise<boolean>;
  readonly onDisconnectGoogleHealth?: () => Promise<boolean>;
  /** After an unlink worked and its chip went away: where focus goes next. */
  readonly afterUnlink?: () => void;
  /** Starting state, for tests: a question open or a failure shown. */
  readonly initial?: UnlinkState;
};

type Chip = Readonly<{ id: string; label: string; onRemove?: () => Promise<boolean> }>;

/**
 * Skill-style chips for wearables that are already linked. The × asks first,
 * because unlinking deletes the synced data for good. The question and a
 * failure open in the row, under the chips, so they fit a phone. While the
 * request runs a second tap does nothing; a failed unlink leaves the chip and
 * says so, and focus goes back to its ×.
 */
export const WearableChips = ({
  oura,
  whoop,
  googleHealth,
  onDisconnectOura,
  onDisconnectWhoop,
  onDisconnectGoogleHealth,
  afterUnlink,
  initial = UNLINK_IDLE,
}: WearableChipsProps) => {
  const [unlink, step] = useReducer(unlinkStep, initial);
  const removers = useRef(new Map<string, HTMLButtonElement>());
  // The × that opened the question, focused again after "Keep it linked".
  const opener = useRef<HTMLButtonElement | null>(null);
  const chips: Chip[] = [];
  if (oura?.connected)
    chips.push({ id: "oura", label: "Oura", onRemove: onDisconnectOura });
  if (whoop?.connected)
    chips.push({ id: "whoop", label: "WHOOP", onRemove: onDisconnectWhoop });
  if (googleHealth?.connected) {
    chips.push({
      id: "google-health",
      label: "Google Health",
      onRemove: onDisconnectGoogleHealth,
    });
  }
  if (chips.length === 0) return null;
  const asked = chips.find((chip) => chip.id === unlink.asking && chip.onRemove);
  const failed = chips.find((chip) => chip.id === unlink.failed);

  const confirm = (chip: Chip) => {
    const remove = chip.onRemove;
    if (remove === undefined || unlink.running !== null) return;
    step({ kind: "confirm", id: chip.id });
    void remove()
      .catch(() => false)
      .then((ok) => {
        step({ kind: "done", id: chip.id, ok });
        requestAnimationFrame(() =>
          ok ? afterUnlink?.() : focusIfFree(removers.current.get(chip.id)),
        );
      });
  };

  return (
    <>
      {chips.map((chip) => (
        <span
          key={chip.id}
          className="border-foreground/25 bg-muted/40 text-foreground inline-flex items-center gap-1.5 rounded-full border py-1 pr-1.5 pl-3 text-xs font-medium"
          title={`${chip.label} linked`}
        >
          <span className="bg-foreground size-1.5 rounded-full" aria-hidden />
          {chip.label}
          {chip.onRemove ? (
            <button
              ref={(node) => {
                if (node) removers.current.set(chip.id, node);
                else removers.current.delete(chip.id);
              }}
              type="button"
              disabled={unlink.running !== null}
              aria-expanded={unlink.asking === chip.id}
              onClick={(event) => {
                opener.current = event.currentTarget;
                step({ kind: "ask", id: chip.id });
              }}
              className="text-muted-foreground hover:text-foreground relative inline-flex size-4 min-h-0 min-w-0 items-center justify-center rounded-full transition-colors after:absolute after:-inset-1 after:content-[''] disabled:opacity-50 pointer-coarse:size-6 pointer-coarse:after:-inset-2.5"
              aria-label={`Disconnect ${chip.label}`}
            >
              <svg
                viewBox="0 0 24 24"
                className="size-3"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                aria-hidden
              >
                <path d="m6 6 12 12M18 6 6 18" />
              </svg>
            </button>
          ) : null}
        </span>
      ))}
      {asked ? (
        <div className="basis-full">
          <ConfirmStep
            text={unlinkQuestion(asked.label)}
            confirmLabel={UNLINK_CONFIRM}
            cancelLabel={UNLINK_CANCEL}
            destroys
            busy={unlink.running === asked.id}
            returnFocus={opener}
            onConfirm={() => confirm(asked)}
            onCancel={() => step({ kind: "cancel" })}
          />
        </div>
      ) : null}
      {failed ? (
        <p role="alert" className="text-destructive basis-full text-xs">
          {unlinkFailed(failed.label)}
        </p>
      ) : null}
    </>
  );
};
