"use client";

import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useId, useRef, useState } from "react";

import type { CatalogModel } from "@/infrastructure/model-catalog";
import { Button } from "@/infrastructure/ui-kit/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/infrastructure/ui-kit/popover";
import { SegmentedControl } from "@/infrastructure/ui-kit/segmented-control";
import { cn } from "@/infrastructure/ui";

import {
  autoModelName,
  boxChecked,
  boxDisabled,
  canAddSpecialist,
  type ChatMode,
  compareRows,
  MODE_COPY,
  type ModeContext,
  modeLine,
  modeSummary,
  type ModeState,
  offeredModes,
  pickerFooter,
  type PickerList,
  plainModelRows,
  LIMIT_REASON,
  rowSubline,
  setCompareModel,
  setMode,
  setSpecialistModel,
  specialistModel,
  specialistModelChoices,
  specialistOf,
  specialistPicks,
  specialistRows,
  specialistTools,
  toggleRow,
} from "./chat-modes";

/**
 * The mode and models picker (SPEC 7.4): opens upward from the mode pill.
 * A segmented "Mode" control, the mode's line, then for Basic one radio
 * group of models, for Specialists the ones answering with their models and
 * an add button, and for Compare two checkbox groups, a ticked specialist
 * with its model. A box whose change would break the rule is disabled and
 * says why; in incognito, rows not on this machine stay listed, greyed.
 *
 * The panel is never taller than the room above the pill (Radix's available
 * height, 16 px from the edge): the mode and the footer stay put and the
 * rows scroll between them, so a short window shows every row by scrolling
 * instead of cutting the list off.
 */

export const AGENTS_HREF = "/customize/agents";

/** The panel's one scrolling list, between the pinned mode and footer. */
const LIST = "flex min-h-0 flex-1 flex-col gap-row overflow-y-auto overscroll-contain";

/**
 * One row of the panel: one line of Interface text, the name only. A ticked
 * row is Medium; an unticked one is muted, so the chosen ones stand out
 * without a second mark (design system, "Type" and "Contrast").
 */
const ROW = "text-interface flex items-center gap-2 rounded-md px-3 py-2";

/** The footer's id: a row held back by the three-answer limit points to it. */
const LimitNote = createContext<string | undefined>(undefined);

const PILL =
  "border-input hover:bg-muted text-foreground inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";

const RowBox = ({
  row,
  list,
  state,
  context,
  prompt,
  onChange,
}: Readonly<{
  row: CatalogModel;
  list: PickerList;
  state: ModeState;
  context: ModeContext;
  prompt: string;
  onChange: (state: ModeState) => void;
}>) => {
  const reasonId = useId();
  const limitNote = useContext(LimitNote);
  const reason = boxDisabled(state, list, row.id, context, prompt);
  const checked = boxChecked(state, list, row.id, context, prompt);
  // The limit is said once, in the footer; any other reason stays on its row.
  const atLimit = reason === LIMIT_REASON;
  return (
    <li>
      <label
        className={cn(
          ROW,
          "hover:bg-muted",
          reason !== null && "cursor-not-allowed",
          checked ? "text-foreground font-medium" : "text-muted-foreground",
        )}
      >
        <input
          type={list === "basic" ? "radio" : "checkbox"}
          name={list === "basic" ? "basic-model" : undefined}
          className="accent-foreground shrink-0"
          checked={checked}
          disabled={reason !== null}
          aria-describedby={reason === null ? undefined : atLimit ? limitNote : reasonId}
          onChange={() => onChange(toggleRow(state, list, row.id, context, prompt))}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate">{row.name}</span>
          {/* What tells two rows apart: a model's id or vendor, a specialist's model and tools. */}
          <span className="text-caption text-muted-foreground block truncate font-normal">
            {rowSubline(row)}
          </span>
          {reason === null || atLimit ? null : (
            <span id={reasonId} className="text-caption block font-normal">
              {reason}
            </span>
          )}
        </span>
      </label>
    </li>
  );
};

const RowGroup = ({
  legend,
  rows,
  list,
  ...rest
}: Readonly<{
  legend: string;
  rows: readonly CatalogModel[];
  list: PickerList;
  state: ModeState;
  context: ModeContext;
  prompt: string;
  onChange: (state: ModeState) => void;
}>) =>
  rows.length === 0 ? null : (
    <fieldset className="min-w-0">
      <legend className="text-eyebrow px-3 pb-1">{legend}</legend>
      <ul className="flex flex-col">
        {rows.map((row) => (
          <RowBox key={row.id} row={row} list={list} {...rest} />
        ))}
      </ul>
    </fieldset>
  );

type PanelProps = Readonly<{
  state: ModeState;
  context: ModeContext;
  prompt: string;
  onChange: (state: ModeState) => void;
}>;

type Choice = Readonly<{ id: string; name: string; reason: string | null }>;

/** More choices than this open the panel's second face instead of an inline list. */
export const INLINE_CHOICES_MAX = 5;

/**
 * What the panel's second face shows: one specialist's models, to pick from.
 * `opener` marks the button that opened it (`data-model-choice`), which takes
 * the focus back. A stable key, not a React id: that button is drawn anew when
 * the face closes, and a new id would not match the old one. It names the
 * specialist and the place of its model, so a specialist on two models in
 * Compare gets the focus back on the right one.
 */
export type ModelFace = Readonly<{
  label: string;
  opener: string;
  /** The specialist's row: its other model button takes the focus if this one is gone. */
  group?: string;
  value: string | null;
  choices: readonly Choice[];
  onPick: (modelId: string) => void;
}>;

/** Set by the panel: opens its second face. Absent outside it, where lists stay inline. */
export const OpenFace = createContext<((face: ModelFace) => void) | null>(null);

const ARROW_KEYS = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"]);

/** Whether a key on a model's radio moves through the group (the browser's arrows). */
export const movesChoice = (key: string): boolean => ARROW_KEYS.has(key);

/** What happened on a model's radio, in the order the browser reports it. */
export type ChoiceEvent = Readonly<
  | { type: "keydown"; key: string }
  | { type: "keyup" }
  | { type: "click" }
  | { type: "leave" }
>;

/**
 * One step of choosing a model from its radios: whether an arrow is in play,
 * and whether this event picks the model. In a radio group the arrow keys
 * move the tick, and the browser fires a click for each step; picking on
 * those would choose a model, and close the list, while a keyboard user is
 * only looking. So a click an arrow caused only moves
 * the tick; Enter, Space or a click or tap picks, also on the radio already
 * ticked (which fires a click but no change). An arrow that moves nothing, or
 * a keyup that never came, is cleared on keyup and when the focus leaves the
 * list.
 */
export const choiceStep = (
  byArrow: boolean,
  event: ChoiceEvent,
): Readonly<{ byArrow: boolean; picks: boolean }> => {
  switch (event.type) {
    case "keydown":
      if (movesChoice(event.key)) return { byArrow: true, picks: false };
      if (event.key === "Enter" || event.key === " ")
        return { byArrow: false, picks: true };
      return { byArrow, picks: false };
    case "click":
      return { byArrow: false, picks: !byArrow };
    case "keyup":
    case "leave":
      return { byArrow: false, picks: false };
  }
};

/** The models as radios: one per row, a model that cannot run kept with its reason. */
const ChoiceRows = ({
  name,
  value,
  choices,
  onPick,
}: Readonly<{
  name: string;
  value: string | null;
  choices: readonly Choice[];
  onPick: (modelId: string) => void;
}>) => {
  // The arrows move this tick; picking commits it, leaving the list puts it back.
  const [moved, setMoved] = useState(value);
  // True from an arrow's keydown until the click it causes, its keyup, or leaving the list.
  const byArrow = useRef(false);
  const step = (event: ChoiceEvent): boolean => {
    const next = choiceStep(byArrow.current, event);
    byArrow.current = next.byArrow;
    return next.picks;
  };
  return choices.map((choice) => (
    <label
      key={choice.id}
      className={cn(
        ROW,
        "hover:bg-muted",
        choice.id === value ? "text-foreground font-medium" : "text-foreground",
        choice.reason !== null && "text-muted-foreground cursor-not-allowed",
      )}
    >
      <input
        type="radio"
        name={name}
        className="accent-foreground shrink-0"
        checked={choice.id === moved}
        disabled={choice.reason !== null}
        onChange={() => setMoved(choice.id)}
        onClick={() => {
          if (step({ type: "click" }) && choice.reason === null) onPick(choice.id);
        }}
        onKeyDown={(event) => {
          if (!step({ type: "keydown", key: event.key })) return;
          event.preventDefault();
          if (choice.reason === null) onPick(choice.id);
        }}
        onKeyUp={() => step({ type: "keyup" })}
        onBlur={(event) => {
          // Only when the focus leaves the list, not when it moves to another of its radios.
          const to = event.relatedTarget;
          if (to instanceof HTMLInputElement && to.name === name) return;
          step({ type: "leave" });
          setMoved(value);
        }}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{choice.name}</span>
        {choice.reason === null ? null : (
          <span className="text-caption text-muted-foreground block font-normal">
            {choice.reason}
          </span>
        )}
      </span>
    </label>
  ));
};

/** A value for a double-quoted attribute selector. */
const attrValue = (value: string): string => value.replace(/["\\]/g, "\\$&");

/**
 * The model button to give the focus back to: the one that was used, or, when
 * it is gone, another of its specialist's. In Compare a specialist on two
 * models whose second row gets the first row's model becomes one row, and the
 * second button is no longer drawn.
 */
export const findModelButton = <T,>(
  find: (selector: string) => T | null,
  opener: string,
  group?: string,
): T | null =>
  find(`[data-model-choice="${attrValue(opener)}"]`) ??
  (group === undefined ? null : find(`[data-model-group="${attrValue(group)}"]`));

/** Puts the focus back on a model's button once it is drawn again. */
const focusModelChoice = (opener: string, group?: string) =>
  requestAnimationFrame(() =>
    findModelButton(
      (selector) => document.querySelector<HTMLElement>(selector),
      opener,
      group,
    )?.focus(),
  );

/**
 * A specialist's model, chosen inside the panel, never in a native select
 * (its menu was drawn over the row's text, Mac app, 25 Dec) nor a second
 * popover (design system, "Popups"). A button names the current model. Up to
 * five models open as a list right below the row; more open the panel's
 * second face, with Back. Picking a model closes either, and the focus goes
 * back to the button.
 */
export const ModelChoice = ({
  label,
  opener = label,
  group,
  value,
  choices,
  onPick,
  defaultOpen = false,
}: Readonly<{
  label: string;
  /** Finds this button again after a pick; unique in the panel. Defaults to the label. */
  opener?: string;
  /** The specialist's row, shared by its model buttons; the focus falls back to it. */
  group?: string;
  value: string | null;
  choices: readonly Choice[];
  onPick: (modelId: string) => void;
  /** Starts open; for tests, which render without clicks. */
  defaultOpen?: boolean;
}>) => {
  const openFace = useContext(OpenFace);
  const [open, setOpen] = useState(defaultOpen);
  const listId = useId();
  const current = choices.find(({ id }) => id === value)?.name ?? value ?? "No model";
  const onFace = openFace !== null && choices.length > INLINE_CHOICES_MAX;
  const inlineOpen = open && !onFace;
  return (
    <>
      <button
        type="button"
        data-model-choice={opener}
        data-model-group={group}
        aria-label={
          onFace
            ? `${label}: ${current}, choose from ${choices.length} models`
            : `${label}: ${current}`
        }
        aria-expanded={onFace ? undefined : inlineOpen}
        aria-controls={onFace ? undefined : listId}
        onClick={() =>
          onFace
            ? openFace({ label, opener, group, value, choices, onPick })
            : setOpen(!open)
        }
        // Quiet text at the end of its row, no outline: on a touch screen the
        // button is still 44 px tall to tap (globals.css), but draws no box.
        className="text-caption text-muted-foreground hover:text-foreground ms-auto inline-flex max-w-[11rem] min-w-0 shrink-0 items-center gap-1 rounded-md px-1 font-mono"
      >
        <span className="truncate">{current}</span>
        {onFace ? (
          <ChevronRight aria-hidden className="size-3.5 shrink-0" />
        ) : (
          <ChevronDown
            aria-hidden
            className={cn("size-3.5 shrink-0", inlineOpen && "rotate-180")}
          />
        )}
      </button>
      {inlineOpen ? (
        <fieldset
          id={listId}
          className="border-border mt-1 flex min-w-0 basis-full flex-col rounded-md border p-1"
        >
          <legend className="sr-only">{label}</legend>
          <ChoiceRows
            name={listId}
            value={value}
            choices={choices}
            onPick={(modelId) => {
              onPick(modelId);
              setOpen(false);
              focusModelChoice(opener, group);
            }}
          />
        </fieldset>
      ) : null}
    </>
  );
};

/**
 * The panel's second face: Back at the top left, the specialist's name, then
 * its models as the panel's one scrolling list. The search over this list
 * comes with "Get more models".
 */
export const ModelFacePanel = ({
  face,
  onBack,
}: Readonly<{ face: ModelFace; onBack: () => void }>) => {
  const back = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const name = useId();
  useEffect(() => {
    back.current?.focus();
    // The current model may be far down a long list: bring it into view.
    list.current
      ?.querySelector<HTMLElement>("input:checked")
      ?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <>
      <div className="flex shrink-0 items-center gap-2">
        <Button ref={back} variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft aria-hidden className="size-4" />
          Back
        </Button>
        <p className="text-interface min-w-0 truncate font-medium">{face.label}</p>
      </div>
      {/* The wrapper scrolls, not the fieldset: Chrome does not clip a fieldset's overflow. */}
      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <fieldset className="flex min-w-0 flex-col">
          <legend className="sr-only">{face.label}</legend>
          <ChoiceRows
            name={name}
            value={face.value}
            choices={face.choices}
            onPick={(modelId) => {
              face.onPick(modelId);
              onBack();
            }}
          />
        </fieldset>
      </div>
    </>
  );
};

/**
 * One specialist answering, in Specialists or Compare: its box, its name, the
 * model it runs on as a choice (its own by default, any plain model the
 * catalog offers), and its tools. In Compare a specialist kept on two models
 * from a reopened thread has a choice for each.
 */
const AnsweringRow = ({
  list,
  picks,
  row,
  state,
  context,
  prompt,
  onChange,
}: PanelProps &
  Readonly<{
    list: "specialists" | "compare";
    picks: readonly string[];
    row: CatalogModel;
  }>) => {
  const reasonId = useId();
  const reason = boxDisabled(state, list, row.id, context, prompt);
  const tools = specialistTools(row);
  const setModel = list === "specialists" ? setSpecialistModel : setCompareModel;
  // One line: the box and name (with its tools under it, in Caption), and at
  // the end the model it runs on, as quiet text that opens the choice. An
  // inline choice list wraps onto its own line below.
  return (
    <li className={cn(ROW, "hover:bg-muted flex-wrap gap-y-1")}>
      <label className="text-foreground flex min-w-0 flex-1 items-center gap-2 font-medium">
        <input
          type="checkbox"
          className="accent-foreground shrink-0"
          checked
          disabled={reason !== null}
          aria-describedby={reason === null ? undefined : reasonId}
          onChange={() => onChange(toggleRow(state, list, row.id, context, prompt))}
        />
        <span className="min-w-0">
          <span className="block truncate">{row.name}</span>
          {tools === null ? null : (
            <span className="text-caption text-muted-foreground block truncate font-normal">
              {tools}
            </span>
          )}
        </span>
      </label>
      {picks.map((pick, index) => (
        <ModelChoice
          key={pick}
          label={`Model for ${row.name}`}
          opener={`${list} ${row.id} ${index}`}
          group={`${list} ${row.id}`}
          value={specialistModel(pick, context)}
          choices={specialistModelChoices(pick, context)}
          onPick={(modelId) => onChange(setModel(state, context, prompt, pick, modelId))}
        />
      ))}
      {reason === null ? null : (
        <span
          id={reasonId}
          className="text-caption text-muted-foreground basis-full ps-6"
        >
          {reason}
        </span>
      )}
    </li>
  );
};

/**
 * The Specialists panel: the chosen specialists (one by default), each with
 * its model as a choice, then "Add a specialist", which opens the others
 * while there is room for one more. At three the button stays, disabled,
 * and says why.
 */
const SpecialistsPanel = (props: PanelProps) => {
  const { state, context, prompt } = props;
  const [adding, setAdding] = useState(false);
  const listId = useId();
  const picks = specialistPicks(state, context, prompt);
  const rows = specialistRows(context.catalog);
  const room = canAddSpecialist(state, context, prompt);
  const others = rows.filter(
    (row) => !picks.some((pick) => specialistOf(pick) === row.id),
  );
  const answering = picks.flatMap((pick) => {
    const row = rows.find(({ id }) => id === specialistOf(pick));
    return row === undefined ? [] : [{ pick, row }];
  });
  return (
    <div className={cn(LIST, "gap-2")}>
      {answering.length === 0 ? null : (
        <fieldset className="min-w-0">
          <legend className="text-eyebrow px-3 pb-1">Answering</legend>
          <ul className="flex flex-col">
            {answering.map(({ pick, row }) => (
              <AnsweringRow
                key={row.id}
                list="specialists"
                picks={[pick]}
                row={row}
                {...props}
              />
            ))}
          </ul>
        </fieldset>
      )}
      {others.length === 0 ? null : (
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          disabled={!room}
          aria-expanded={room && adding}
          aria-controls={listId}
          onClick={() => setAdding(!adding)}
        >
          {room
            ? adding
              ? "Hide the other specialists"
              : "Add a specialist"
            : "Three specialists at most"}
        </Button>
      )}
      {room && adding ? (
        <div id={listId}>
          <RowGroup legend="Add" rows={others} list="specialists" {...props} />
        </div>
      ) : null}
    </div>
  );
};

/**
 * Compare's specialists: a ticked one has its model as a choice, as in
 * Specialists (#859); the others are plain boxes.
 */
const CompareSpecialists = (props: PanelProps) => {
  const rows = specialistRows(props.context.catalog);
  const picked = compareRows(props.state, props.context, props.prompt);
  return rows.length === 0 ? null : (
    <fieldset className="min-w-0">
      <legend className="text-eyebrow px-3 pb-1">Specialists</legend>
      <ul className="flex flex-col">
        {rows.map((row) => {
          const picks = picked.filter((id) => specialistOf(id) === row.id);
          return picks.length === 0 ? (
            <RowBox key={row.id} row={row} list="compare" {...props} />
          ) : (
            <AnsweringRow
              key={row.id}
              list="compare"
              picks={picks}
              row={row}
              {...props}
            />
          );
        })}
      </ul>
    </fieldset>
  );
};

export const ModePicker = ({
  state,
  context,
  prompt,
  onChange,
  disabled = false,
  container,
}: Readonly<{
  state: ModeState;
  context: ModeContext;
  prompt: string;
  onChange: (state: ModeState) => void;
  disabled?: boolean;
  /** Where the panel is drawn; inside the phone's ask sheet, the sheet itself. */
  container?: HTMLElement | null;
}>) => {
  const summary = modeSummary(state, context, prompt);
  const modes = offeredModes(context);
  const autoModel = autoModelName(context);
  const shared = { state, context, prompt, onChange };
  const [face, setFace] = useState<ModelFace | null>(null);
  const footerId = useId();
  const closeFace = () => {
    const opener = face?.opener;
    const group = face?.group;
    setFace(null);
    // The opener is drawn again once the face is gone; it takes the focus back.
    if (opener !== undefined) focusModelChoice(opener, group);
  };
  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) setFace(null);
      }}
    >
      <PopoverTrigger
        className={PILL}
        disabled={disabled}
        aria-label={`Mode and models: ${summary}`}
      >
        {summary}
      </PopoverTrigger>
      <PopoverContent
        side="top"
        container={container}
        collisionPadding={16}
        className="p-panel gap-row flex max-h-[min(var(--radix-popover-content-available-height),36rem)] w-[25rem] max-w-[calc(100vw-2rem)] flex-col"
      >
        <LimitNote value={footerId}>
          <OpenFace value={setFace}>
            {face !== null ? (
              <ModelFacePanel face={face} onBack={closeFace} />
            ) : (
              <>
                <div className="gap-row flex shrink-0 flex-col">
                  <SegmentedControl<ChatMode>
                    label="Mode"
                    size="sm"
                    options={modes.map((mode) => ({
                      value: mode,
                      label: MODE_COPY[mode].label,
                    }))}
                    value={state.mode}
                    onChange={(mode) => onChange(setMode(state, mode))}
                  />
                  <p className="text-caption text-muted-foreground">
                    {modeLine(state.mode, context.catalog)}
                  </p>
                </div>
                {state.mode === "auto" && specialistRows(context.catalog).length === 0 ? (
                  autoModel === null ? null : (
                    <p className="text-caption text-muted-foreground shrink-0">
                      Runs on {autoModel}.
                    </p>
                  )
                ) : state.mode === "auto" ? (
                  <p className="text-caption shrink-0">
                    {autoModel === null ? null : (
                      <span className="text-muted-foreground">
                        Runs its pick on {autoModel}, with that specialist&rsquo;s
                        tools.{" "}
                      </span>
                    )}
                    <Link href={AGENTS_HREF} className="underline underline-offset-2">
                      The specialists Auto picks from
                    </Link>
                  </p>
                ) : state.mode === "basic" ? (
                  <div className={LIST}>
                    <RowGroup
                      legend="Model"
                      rows={plainModelRows(context.catalog)}
                      list="basic"
                      {...shared}
                    />
                  </div>
                ) : state.mode === "specialists" ? (
                  <SpecialistsPanel {...shared} />
                ) : (
                  <div className={LIST}>
                    <CompareSpecialists {...shared} />
                    <RowGroup
                      legend="Models"
                      rows={plainModelRows(context.catalog)}
                      list="compare"
                      {...shared}
                    />
                  </div>
                )}
              </>
            )}
          </OpenFace>
        </LimitNote>
        <p
          id={footerId}
          className="border-border text-caption text-muted-foreground shrink-0 border-t pt-3"
        >
          {pickerFooter(state, context, prompt)}
        </p>
      </PopoverContent>
    </Popover>
  );
};
