"use client";

import { useId, useState } from "react";

import {
  type FeatureGroupView,
  type FeatureRow,
  groupCountText,
} from "./feature-switch-view";
import type { FeatureId } from "./feature-switches";
import { cn } from "./ui";
import { ConfirmStep, TURN_ON } from "./ui-kit/confirm-step";
import { ChevronIcon } from "./ui-kit/icons";
import { StatusBadge } from "./ui-kit/status-badge";
import { Switch } from "./ui-kit/switch";

/**
 * The feature switches, the same in Get started and in Settings: one row per
 * group that opens in place and says how many of its features are on, and
 * under it one switch per feature with one plain line. Turning on personal
 * data or something that goes online first asks, in words, and changes
 * nothing until "Turn on"; turning anything off needs no question.
 *
 * It keeps no choice itself: the caller holds the stores and saves them.
 */
export const FeatureGroups = ({
  groups,
  busy = false,
  errors = {},
  showChanged = false,
  onToggle,
}: Readonly<{
  groups: readonly FeatureGroupView[];
  /** While a save runs: switches and "Turn on" wait. */
  busy?: boolean;
  /** A sentence per switch whose last save was refused. */
  errors?: Readonly<Partial<Record<FeatureId, string>>>;
  /**
   * The fuller list, as Settings draws it: what each source under a switch
   * reads, each usable switch's safe default, and whether it still has it or
   * was changed. A row this server cannot use says why in place of the
   * default.
   */
  showChanged?: boolean;
  onToggle: (id: FeatureId, on: boolean) => void;
}>) => {
  const [open, setOpen] = useState<readonly string[]>([]);
  const [confirming, setConfirming] = useState<FeatureId | null>(null);
  const baseId = useId();
  if (groups.length === 0) return null;
  return (
    <ul className="border-border divide-border divide-y rounded-lg border">
      {groups.map((group) => {
        const isOpen = open.includes(group.id);
        const panelId = `${baseId}-${group.id}`;
        return (
          <li key={group.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() =>
                setOpen((current) =>
                  isOpen
                    ? current.filter((id) => id !== group.id)
                    : [...current, group.id],
                )
              }
              className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 py-2.5 text-left"
            >
              <ChevronIcon
                className={cn(
                  "text-muted-foreground transition-transform",
                  isOpen && "rotate-90",
                )}
              />
              <span className="min-w-0 flex-1 text-sm font-medium">{group.label}</span>
              <span className="metric shrink-0">{groupCountText(group)}</span>
            </button>
            <ul id={panelId} hidden={!isOpen} className="bg-background/40 pb-1">
              {group.rows.map((row) => (
                <FeatureItem
                  key={row.id}
                  row={row}
                  busy={busy}
                  confirming={confirming === row.id}
                  error={errors[row.id] ?? ""}
                  showChanged={showChanged}
                  onSwitch={(on) => {
                    if (on && row.confirmOn !== null) setConfirming(row.id);
                    else onToggle(row.id, on);
                  }}
                  onConfirm={() => {
                    setConfirming(null);
                    onToggle(row.id, true);
                  }}
                  onCancel={() => setConfirming(null)}
                />
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
};

const FeatureItem = ({
  row,
  busy,
  confirming,
  error,
  showChanged,
  onSwitch,
  onConfirm,
  onCancel,
}: Readonly<{
  row: FeatureRow;
  busy: boolean;
  confirming: boolean;
  error: string;
  showChanged: boolean;
  onSwitch: (on: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}>) => (
  <li className="flex flex-col gap-2 py-2.5 pr-3 pl-9 sm:pl-10">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div className="min-w-0">
        <p className="text-sm">{row.label}</p>
        <p className="text-muted-foreground text-xs leading-relaxed">{row.line}</p>
        {[...row.details, ...(showChanged ? row.covers : [])].map((detail) => (
          <p key={detail} className="text-muted-foreground mt-1 text-xs leading-relaxed">
            {detail}
          </p>
        ))}
        {row.unavailable !== null || row.partly || showChanged ? (
          <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            {showChanged && row.unavailable === null ? (
              <span className="metric">
                Safe default: {row.safeDefault ? "On" : "Off"}
              </span>
            ) : null}
            {row.unavailable !== null ? (
              <>
                <StatusBadge tone="off">Unavailable</StatusBadge>
                <span className="text-muted-foreground text-xs">{row.unavailable}</span>
              </>
            ) : showChanged ? (
              <StatusBadge tone={row.isDefault ? "ok" : "neutral"}>
                {row.isDefault ? "Default" : "Changed"}
              </StatusBadge>
            ) : null}
            {row.unavailable === null && row.partly ? (
              <span className="text-muted-foreground text-xs">
                Partly on. Turn it off and on again to switch on every part.
              </span>
            ) : null}
          </p>
        ) : null}
      </div>
      {row.unavailable !== null ? null : row.locked === null ? (
        <Switch
          checked={row.on}
          disabled={busy || confirming}
          label={row.label}
          onChange={onSwitch}
        />
      ) : (
        <span className="flex max-w-40 flex-col items-end gap-1 text-right">
          <StatusBadge tone="off">{row.on ? "On" : "Off"}</StatusBadge>
          <span className="text-muted-foreground text-xs">{row.locked}</span>
        </span>
      )}
    </div>
    {confirming && row.confirmOn !== null ? (
      <ConfirmStep
        text={row.confirmOn}
        confirmLabel={TURN_ON.confirm}
        cancelLabel={TURN_ON.cancel}
        busy={busy}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    ) : null}
    {error === "" ? null : (
      <p role="alert" className="text-destructive text-xs">
        {error}
      </p>
    )}
  </li>
);
