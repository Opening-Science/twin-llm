import { litPartsHidden } from "@/packages/anatomy/highlight";

import { type PanelRow } from "../body-panel";
import { HIGHLIGHT_GROUPS, HIGHLIGHT_HIDDEN, HIGHLIGHT_SYSTEMS } from "./anatomy-copy";
import { type AnatomyState } from "./anatomy-state";
import { highlightOptions, type HighlightOption } from "./highlight-options";

const HEADING: Partial<Record<HighlightOption["section"], string>> = {
  groups: HIGHLIGHT_GROUPS,
  systems: HIGHLIGHT_SYSTEMS,
};

/** The loaded atlas's organs, then its systems: the Highlight menu's choices as panel rows. */
export const partRows = (load: AnatomyState["load"]): readonly PanelRow[] => {
  if (load.kind !== "ready") return [];
  const options = highlightOptions(load);
  return (["groups", "systems"] as const).flatMap((section) =>
    options
      .filter((option) => option.section === section)
      .map((option) => ({
        id: option.value,
        label: option.label,
        value: null,
        group: HEADING[section] ?? null,
      })),
  );
};

/** A loaded atlas without single organs (the male one), so a search finds only systems. */
export const hasSystemsOnly = (load: AnatomyState["load"]): boolean =>
  load.kind === "ready" && load.groups.length === 0;

/** Says so when the lit part is hidden by a layer or system switch. */
export const partsNote = (
  state: Pick<
    AnatomyState,
    "load" | "highlight" | "layers" | "hiddenSystems" | "hiddenGroups"
  >,
): string | null =>
  state.load.kind === "ready" &&
  litPartsHidden(
    state.highlight,
    state.load.parts,
    state.layers,
    state.hiddenSystems,
    state.hiddenGroups,
  )
    ? HIGHLIGHT_HIDDEN
    : null;
