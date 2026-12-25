"use client";

import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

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
  modeSummary,
  type ModeState,
  offeredModes,
  pickerFooter,
  type PickerList,
  plainModelRows,
  rowRunsHere,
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
const LIST = "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain";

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
  const reason = boxDisabled(state, list, row.id, context, prompt);
  const local = rowRunsHere(row.id, context);
  return (
    <li>
      <label
        className={cn(
          "hover:bg-muted flex items-start gap-2 rounded-md px-2 py-1.5 text-sm",
          reason !== null && "cursor-not-allowed",
          !local && "text-muted-foreground",
        )}
      >
        <input
          type={list === "basic" ? "radio" : "checkbox"}
          name={list === "basic" ? "basic-model" : undefined}
          className="accent-foreground mt-0.5"
          checked={boxChecked(state, list, row.id, context, prompt)}
          disabled={reason !== null}
          aria-describedby={reason === null ? undefined : reasonId}
          onChange={() => onChange(toggleRow(state, list, row.id, context, prompt))}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{row.name}</span>
          <span className="text-muted-foreground block truncate text-xs">
            {rowSubline(row)}
          </span>
          {reason === null ? null : (
            <span id={reasonId} className="text-muted-foreground block text-xs">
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
      <legend className="text-eyebrow px-2 pb-1">{legend}</legend>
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
 * Its label also marks the button that opened it (`data-face-opener`), which
 * takes the focus back. A label, not an id: that button is drawn anew when the
 * face closes, and a new React id would not match the old one.
 */
export type ModelFace = Readonly<{
  label: string;
  value: string | null;
  choices: readonly Choice[];
  onPick: (modelId: string) => void;
}>;

/** Set by the panel: opens its second face. Absent outside it, where lists stay inline. */
export const OpenFace = createContext<((face: ModelFace) => void) | null>(null);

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
}>) =>
  choices.map((choice) => (
    <label
      key={choice.id}
      className={cn(
        "hover:bg-muted text-foreground flex items-start gap-2 rounded px-1.5 py-1",
        choice.reason !== null && "text-muted-foreground cursor-not-allowed",
      )}
    >
      <input
        type="radio"
        name={name}
        className="accent-foreground mt-0.5"
        checked={choice.id === value}
        disabled={choice.reason !== null}
        onChange={() => onPick(choice.id)}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{choice.name}</span>
        {choice.reason === null ? null : (
          <span className="text-muted-foreground block">{choice.reason}</span>
        )}
      </span>
    </label>
  ));

/**
 * A specialist's model, chosen inside the panel, never in a native select
 * (its menu was drawn over the row's text, Mac app, 25 Dec) nor a second
 * popover (design system, "Popups"). A button names the current model. Up to
 * five models open as a list right below the row; more open the panel's
 * second face, with Back. Picking a model closes either.
 */
export const ModelChoice = ({
  label,
  value,
  choices,
  onPick,
  defaultOpen = false,
  children,
}: Readonly<{
  label: string;
  value: string | null;
  choices: readonly Choice[];
  onPick: (modelId: string) => void;
  /** Starts open; for tests, which render without clicks. */
  defaultOpen?: boolean;
  /** Shown after the button, on the same line (the specialist's tools). */
  children?: ReactNode;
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
        data-face-opener={onFace ? label : undefined}
        aria-label={
          onFace
            ? `${label}: ${current}, choose from ${choices.length} models`
            : `${label}: ${current}`
        }
        aria-expanded={onFace ? undefined : inlineOpen}
        aria-controls={onFace ? undefined : listId}
        onClick={() =>
          onFace ? openFace({ label, value, choices, onPick }) : setOpen(!open)
        }
        // On a touch screen every button is at least 44 px tall (globals.css). The
        // button is that tap area and stays clear; the outline is drawn on the
        // inner span, so the pill looks the same at every size.
        className="group text-foreground inline-flex max-w-[12rem] items-center focus-visible:outline-none"
      >
        <span className="border-input group-hover:bg-muted group-focus-visible:outline-ring inline-flex min-w-0 items-center gap-0.5 rounded-md border px-1.5 py-0.5 group-focus-visible:outline-2 group-focus-visible:outline-offset-2">
          <span className="truncate">{current}</span>
          {onFace ? (
            <ChevronRight aria-hidden className="size-3 shrink-0" />
          ) : (
            <ChevronDown
              aria-hidden
              className={cn("size-3 shrink-0", inlineOpen && "rotate-180")}
            />
          )}
        </span>
      </button>
      {children}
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
  const name = useId();
  useEffect(() => back.current?.focus(), []);
  return (
    <>
      <div className="flex shrink-0 items-center gap-2">
        <Button ref={back} variant="ghost" size="sm" onClick={onBack}>
          <ChevronLeft aria-hidden className="size-4" />
          Back
        </Button>
        <p className="min-w-0 truncate text-sm font-medium">{face.label}</p>
      </div>
      {/* The wrapper scrolls, not the fieldset: Chrome does not clip a fieldset's overflow. */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <fieldset className="flex min-w-0 flex-col text-xs">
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
  return (
    <li className="flex items-start gap-2 rounded-md px-2 py-1.5 text-sm">
      <input
        type="checkbox"
        className="accent-foreground mt-0.5"
        aria-label={row.name}
        checked
        disabled={reason !== null}
        aria-describedby={reason === null ? undefined : reasonId}
        onChange={() => onChange(toggleRow(state, list, row.id, context, prompt))}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{row.name}</span>
        {picks.map((pick) => (
          <div
            key={pick}
            className="text-muted-foreground flex flex-wrap items-center gap-1 text-xs"
          >
            on
            <ModelChoice
              label={`Model for ${row.name}`}
              value={specialistModel(pick, context)}
              choices={specialistModelChoices(pick, context)}
              onPick={(modelId) =>
                onChange(setModel(state, context, prompt, pick, modelId))
              }
            >
              {tools === null ? null : <span>· {tools}</span>}
            </ModelChoice>
          </div>
        ))}
        {reason === null ? null : (
          <span id={reasonId} className="text-muted-foreground block text-xs">
            {reason}
          </span>
        )}
      </span>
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
          <legend className="text-eyebrow px-2 pb-1">Answering</legend>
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
      <legend className="text-eyebrow px-2 pb-1">Specialists</legend>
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
  const closeFace = () => {
    const opener = face?.label;
    setFace(null);
    // The opener is drawn again once the face is gone; it takes the focus back.
    if (opener !== undefined)
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`[data-face-opener="${CSS.escape(opener)}"]`)
          ?.focus(),
      );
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
        className="flex max-h-[min(var(--radix-popover-content-available-height),36rem)] w-[25rem] max-w-[calc(100vw-2rem)] flex-col gap-3 p-3"
      >
        <OpenFace value={setFace}>
          {face !== null ? (
            <ModelFacePanel face={face} onBack={closeFace} />
          ) : (
            <>
              <div className="flex shrink-0 flex-col gap-3">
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
                <p className="text-muted-foreground text-xs leading-snug">
                  {MODE_COPY[state.mode].line}
                </p>
              </div>
              {state.mode === "auto" ? (
                <p className="shrink-0 text-xs">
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
        <p className="border-border text-muted-foreground shrink-0 border-t pt-2 text-xs">
          {pickerFooter(state, context, prompt)}
        </p>
      </PopoverContent>
    </Popover>
  );
};
