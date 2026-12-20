import { Bookmark, X } from "lucide-react";
import { useState } from "react";

import { Button } from "@/infrastructure/ui-kit/button";

import { YOUR_DAY_COPY } from "../../../twin-page-copy";
import { type YourDayChartId } from "../your-day-charts";
import {
  panelChartsOnOffer,
  panelName,
  PANEL_NAME_MAX,
  panelProblem,
  type SavedPanel,
} from "../your-day-panels";

const COPY = YOUR_DAY_COPY.chartPicker.panels;
const outline =
  "focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2";

/** The saved panels, each shown at once in place of the charts on screen (#944). */
export function PickerPanels({
  dialogId,
  panels,
  supported,
  onUse,
  onRemove,
}: Readonly<{
  dialogId: string;
  panels: readonly SavedPanel[];
  supported: ReadonlySet<YourDayChartId>;
  onUse: (panel: SavedPanel) => void;
  onRemove: (name: string) => void;
}>) {
  const titleId = `${dialogId}-panels`;
  return (
    <section aria-labelledby={titleId} className="mb-4">
      <h3 id={titleId} className="mb-2 text-sm font-semibold">
        {COPY.title}
      </h3>
      {panels.length === 0 ? (
        <p className="text-muted-foreground text-xs">{COPY.none}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {panels.map((panel, index) => {
            const onOffer = panelChartsOnOffer(panel, supported);
            // By place, not name: a name with a space would split the id in two.
            const noteId = `${titleId}-${index}-note`;
            return (
              <li
                key={panel.name}
                className="border-input bg-card flex items-center rounded-full border"
              >
                <button
                  type="button"
                  disabled={onOffer.length === 0}
                  aria-label={COPY.show(panel.name, onOffer.length)}
                  aria-describedby={onOffer.length === 0 ? noteId : undefined}
                  onClick={() => onUse(panel)}
                  className={`hover:bg-muted inline-flex max-w-64 items-center gap-1.5 rounded-s-full py-1 ps-3 pe-2 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${outline}`}
                >
                  <Bookmark aria-hidden="true" className="size-3.5 shrink-0" />
                  <span className="truncate font-medium">{panel.name}</span>
                  <span className="text-muted-foreground text-xs whitespace-nowrap tabular-nums">
                    {COPY.count(onOffer.length)}
                  </span>
                </button>
                {onOffer.length === 0 && (
                  <span id={noteId} className="sr-only">
                    {COPY.notOnOffer}
                  </span>
                )}
                <button
                  type="button"
                  aria-label={COPY.remove(panel.name)}
                  onClick={() => onRemove(panel.name)}
                  className={`hover:bg-muted text-muted-foreground hover:text-foreground grid size-7 shrink-0 place-items-center rounded-e-full ${outline}`}
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Name the charts picked in the dialog and keep them as a panel. */
export function PanelSaveForm({
  dialogId,
  draft,
  panels,
  supported,
  onSave,
}: Readonly<{
  dialogId: string;
  draft: readonly YourDayChartId[];
  panels: readonly SavedPanel[];
  supported: ReadonlySet<YourDayChartId>;
  onSave: (panel: SavedPanel) => void;
}>) {
  const [name, setName] = useState("");
  const [status, setStatus] = useState("");
  const inputId = `${dialogId}-panel-name`;
  const hintId = `${dialogId}-panel-hint`;
  const problem = panelProblem(name, draft, supported);
  const kept = panelName(name);
  const existing = panels.find(
    (panel) => panel.name.localeCompare(kept, undefined, { sensitivity: "accent" }) === 0,
  );
  // The name problem shows once something is typed; the others show at once.
  const hint =
    problem && (problem !== "name" || name.length > 0)
      ? COPY.problem[problem]
      : existing
        ? COPY.replaces(existing.name)
        : status;

  const save = () => {
    if (problem) return;
    onSave({ name: kept, charts: draft });
    setStatus(COPY.saved(kept));
    setName("");
  };

  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      <label htmlFor={inputId} className="sr-only">
        {COPY.nameLabel}
      </label>
      <input
        id={inputId}
        value={name}
        maxLength={PANEL_NAME_MAX}
        placeholder={COPY.namePlaceholder}
        aria-describedby={hintId}
        onChange={(event) => {
          setName(event.currentTarget.value);
          setStatus("");
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            save();
          }
        }}
        className="bg-card border-input focus:border-ring focus:outline-ring min-w-0 flex-1 rounded-md border px-3 py-1.5 text-sm focus:outline-2 focus:-outline-offset-2 sm:max-w-64"
      />
      <Button size="md" disabled={problem !== null} onClick={save} className={outline}>
        <Bookmark aria-hidden="true" className="size-4" />
        {COPY.save}
      </Button>
      <p id={hintId} aria-live="polite" className="text-muted-foreground w-full text-xs">
        {hint}
      </p>
    </div>
  );
}
