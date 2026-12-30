"use client";

import {
  AtSign,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Gauge,
  ImagePlus,
  type LucideIcon,
  SearchX,
  SquareSlash,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { EFFORT_COPY, type EffortLevel } from "@/infrastructure/chat-effort";
import { MAX_CHAT_IMAGES } from "@/infrastructure/chat-images";
import { cn } from "@/infrastructure/ui";
import { Button } from "@/infrastructure/ui-kit/button";

import {
  ASK_MENU_CLOSE,
  ASK_ROW_LABELS,
  ASK_SHEET_TITLE,
  type AskSetting,
  commandsRow,
} from "./ask-settings";
import { type ModeContext, modeLine, type ModeState, modeSummary } from "./chat-modes";
import { EffortPanel } from "./effort-panel";
import { ModePanel } from "./mode-picker";
import { UNCHECKED_ANSWERS_COPY, type UncheckedAnswers } from "./unchecked-answers";
import { UncheckedAnswersPanel } from "./unchecked-answers-panel";

/**
 * The menu behind + in the prompt bar (docs/phone-view.md), the same in the
 * dropdown and in the phone's sheet. One header holds the title and the close
 * button. Under it, first what adds to the question, then the settings, each
 * with its current value. A whole row is the button. A setting opens as a
 * second face of the menu with Back, never as a second popover (design
 * system, "Popups", rule 10), and the focus goes back to its row.
 */

const Row = ({
  icon: Icon,
  label,
  value,
  valueClassName,
  setting,
  disabled,
  onClick,
}: Readonly<{
  icon: LucideIcon;
  label: string;
  value?: string;
  valueClassName?: string;
  /** The setting this row opens; left out for a row that acts at once. */
  setting?: AskSetting;
  disabled: boolean;
  onClick: () => void;
}>) => (
  <button
    type="button"
    className="ask-row"
    data-ask-row={setting}
    disabled={disabled}
    onClick={onClick}
  >
    <Icon aria-hidden className="text-muted-foreground size-4 shrink-0" />
    <span className="shrink-0">{label}</span>
    <span className={cn("text-muted-foreground ms-auto truncate", valueClassName)}>
      {value}
    </span>
    {setting === undefined ? null : (
      <ChevronRight aria-hidden className="text-muted-foreground size-4 shrink-0" />
    )}
  </button>
);

export const AskMenu = ({
  onClose,
  draft,
  imageCount,
  readingImages,
  sending,
  streaming,
  onSource,
  onCommand,
  onImage,
  modes,
  context,
  prompt,
  onModes,
  effort,
  onEffort,
  unchecked,
  onUnchecked,
  catalogFailed,
  wearables,
  startFace = null,
}: Readonly<{
  onClose: () => void;
  draft: string;
  imageCount: number;
  readingImages: boolean;
  sending: boolean;
  streaming: boolean;
  onSource: () => void;
  onCommand: () => void;
  onImage: () => void;
  modes: ModeState;
  context: ModeContext;
  prompt: string;
  onModes: (state: ModeState) => void;
  effort: EffortLevel;
  onEffort: (effort: EffortLevel) => void;
  unchecked: UncheckedAnswers;
  onUnchecked: (choice: UncheckedAnswers) => void;
  /** What stands in place of the settings when the model list did not load. */
  catalogFailed: ReactNode | null;
  /** The linked wearables' chips; null when none is linked. */
  wearables: ReactNode | null;
  /** The face it opens on; for tests, which render without clicks. */
  startFace?: AskSetting | null;
}>) => {
  const root = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const left = useRef<AskSetting | null>(null);
  const [face, setFace] = useState<AskSetting | null>(startFace);
  // A specialist's models open as a face of their own, with their own Back.
  const [nested, setNested] = useState(false);

  useEffect(() => {
    if (face !== null) {
      left.current = face;
      back.current?.focus();
    } else if (left.current !== null) {
      root.current
        ?.querySelector<HTMLElement>(`[data-ask-row="${left.current}"]`)
        ?.focus();
      left.current = null;
    }
  }, [face]);

  const command = commandsRow(draft);
  return (
    <div ref={root} className="ask-menu">
      {nested ? null : (
        <div className="ask-menu-header">
          {face === null ? null : (
            <Button ref={back} variant="ghost" size="sm" onClick={() => setFace(null)}>
              <ChevronLeft aria-hidden className="size-4" />
              Back
            </Button>
          )}
          <h2
            // The dialog and the dropdown both start here, not on the close button.
            ref={(element) => element?.setAttribute("autofocus", "")}
            tabIndex={-1}
            data-ask-title
            className={cn("text-base font-medium outline-none", face === null && "ps-3")}
          >
            {face === null ? ASK_SHEET_TITLE : ASK_ROW_LABELS[face]}
          </h2>
        </div>
      )}
      <button
        type="button"
        className="ask-menu-close"
        aria-label={ASK_MENU_CLOSE}
        onClick={onClose}
      >
        <X aria-hidden className="size-4" />
      </button>
      {face === "mode" ? (
        <ModePanel
          state={modes}
          context={context}
          prompt={prompt}
          onChange={onModes}
          onNested={setNested}
        />
      ) : face === "effort" ? (
        <EffortPanel effort={effort} onChange={onEffort} />
      ) : face === "unchecked" ? (
        <UncheckedAnswersPanel choice={unchecked} onChange={onUnchecked} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <Row
            icon={AtSign}
            label={ASK_ROW_LABELS.sources}
            value="@"
            disabled={sending}
            onClick={onSource}
          />
          <Row
            icon={SquareSlash}
            label={command.label}
            {...(command.enabled ? { value: "/" } : {})}
            disabled={sending || !command.enabled}
            onClick={onCommand}
          />
          <Row
            icon={ImagePlus}
            label={ASK_ROW_LABELS.images}
            {...(imageCount === 0
              ? {}
              : { value: `${String(imageCount)} of ${String(MAX_CHAT_IMAGES)} added` })}
            disabled={sending || readingImages || imageCount >= MAX_CHAT_IMAGES}
            onClick={onImage}
          />
          <hr className="border-border mx-3 my-2" />
          {catalogFailed === null ? (
            <>
              <Row
                icon={Cpu}
                label={ASK_ROW_LABELS.mode}
                value={modeSummary(modes, context, prompt)}
                setting="mode"
                disabled={sending}
                onClick={() => setFace("mode")}
              />
              <Row
                icon={Gauge}
                label={ASK_ROW_LABELS.effort}
                value={EFFORT_COPY[effort].label}
                {...(effort === "ultra" ? { valueClassName: "effort-ultra-text" } : {})}
                setting="effort"
                disabled={sending}
                onClick={() => setFace("effort")}
              />
              <Row
                icon={SearchX}
                label={ASK_ROW_LABELS.unchecked}
                value={UNCHECKED_ANSWERS_COPY[unchecked].label}
                setting="unchecked"
                disabled={sending || streaming}
                onClick={() => setFace("unchecked")}
              />
            </>
          ) : (
            <div className="px-3 py-2">{catalogFailed}</div>
          )}
          {wearables === null ? null : (
            <div className="flex flex-col gap-2 px-3 py-3 text-sm">
              <span>{ASK_ROW_LABELS.wearables}</span>
              <span className="flex flex-wrap gap-x-2 gap-y-3">{wearables}</span>
            </div>
          )}
          <p className="text-muted-foreground px-3 pt-2 text-xs leading-snug">
            {modeLine(modes.mode, context.catalog)}
          </p>
        </div>
      )}
    </div>
  );
};
